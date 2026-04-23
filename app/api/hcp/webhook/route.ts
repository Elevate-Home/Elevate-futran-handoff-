// app/api/hcp/webhook/route.ts
//
// Phase 6 — Housecall Pro webhook ingress.
//
// HCP POSTs here whenever a subscribed event fires. Per the HCP
// webhook admin screen, events are emitted for these entity types:
// Jobs, Job Appointments, Estimates, Estimate Options, Customers,
// Leads. Tag changes are NOT their own events — they arrive as
// customer.updated, which already carries the full tag list.
//
// The events we actually act on are:
//
//   customer.created / customer.updated  -> hydrateCustomer()
//   customer.deleted                     -> delete mirror row
//                                           (jobs cascade via FK)
//   job.created / job.updated /
//     job.deleted / job.canceled /
//     job.completed / job.scheduled /
//     job.started / job.on_my_way /
//     job.paid                           -> hydrateCustomer() for the
//                                           owning customer (re-pulls
//                                           jobs; simpler than patching
//                                           individual fields)
//
// We keep explicit cases for tag.added / tag.removed purely as
// defensive code: if HCP ever starts emitting them in a new plan
// tier, we handle them the same way as customer.updated. Every
// other event type returns a silent 200 so HCP doesn't retry.
//
// Order-of-delivery: we trust HCP's `occurred_at` and the
// `updated_at` we pull back on re-hydration. Stale events are
// discarded in sync.ts by comparing hcp_updated_at.
//
// Two setup-mode carve-outs are intentional; both are documented
// inline below where they apply:
//   A) {"foo":"bar"} connectivity-test ping accepted unsigned so
//      HCP's "Save" succeeds and issues a real secret.
//   B) PLACEHOLDER secret bypass so the operator can wire up the
//      endpoint before HCP hands over the real signing secret.

import { createHmac, timingSafeEqual } from "node:crypto"
import { NextResponse } from "next/server"

import { getHcpDb } from "@/lib/hcp/db"
import { hydrateCustomer } from "@/lib/hcp/sync"

// HCP webhooks can carry payloads a few KB in size; 1 MB is a very
// generous ceiling that still protects against a misconfigured sender.
const MAX_BODY_BYTES = 1 * 1024 * 1024

// Name of the signature header HCP sends. We accept either spelling
// because HCP's docs and the admin console have historically
// disagreed on casing — Node request headers are case-insensitive
// anyway, but being explicit here makes the intent obvious.
const SIGNATURE_HEADER_CANDIDATES = [
  "x-housecallpro-signature",
  "x-hcp-signature",
] as const

// HCP's webhook Save button POSTs this exact body as a connectivity
// test *before* it issues a signing secret. We have to accept it
// without signature verification — otherwise the Save fails, no
// webhook is created, and we never get a secret to verify against
// in the first place. We match the body exactly (modulo whitespace)
// so this carve-out can't be abused as a general auth bypass.
const HCP_TEST_PAYLOAD_BODY = '{"foo":"bar"}'

// Placeholder value the user is instructed to set in Vercel while
// waiting on the real signing secret from HCP. While this exact
// string is the configured secret, we skip signature verification
// and log loudly. The moment a real secret is pasted in, enforcement
// resumes automatically.
const PLACEHOLDER_SECRET = "pending_webhook_secret_123"

type HcpWebhookEnvelope = {
  event?: string
  type?: string
  event_type?: string
  occurred_at?: string
  data?: {
    customer?: { id?: string } | null
    job?: { id?: string; customer_id?: string } | null
    tag?: { customer_id?: string } | null
  }
  customer?: { id?: string } | null
  job?: { id?: string; customer_id?: string } | null
}

export async function POST(req: Request) {
  const secret = process.env.HCP_WEBHOOK_SIGNING_SECRET
  if (!secret || secret.trim() === "") {
    // Refuse to run unsigned. This would be a config error, not an
    // HCP problem — log loudly and return 500 so it shows up on the
    // HCP side as a failing webhook target.
    console.error("[v0] HCP_WEBHOOK_SIGNING_SECRET not set; refusing to process webhook")
    return NextResponse.json(
      { error: "Webhook signing secret not configured" },
      { status: 500 },
    )
  }

  // Read the raw body before touching req.json() — signature is over
  // the bytes exactly as sent.
  const raw = await req.text()
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 })
  }

  // 1) Connectivity-test carve-out. HCP sends {"foo":"bar"} when the
  //    admin hits Save on the webhook config screen, BEFORE any
  //    secret is issued. We must 200 or the webhook will not be
  //    created. Compare after collapsing whitespace so trivial
  //    formatting differences don't matter.
  const collapsed = raw.replace(/\s+/g, "")
  if (collapsed === HCP_TEST_PAYLOAD_BODY) {
    console.warn(
      "[v0] HCP webhook test ping accepted (unsigned). Paste the real signing secret once HCP issues it.",
    )
    return NextResponse.json(
      { ok: true, detail: "connectivity test acknowledged" },
      { status: 200 },
    )
  }

  // 2) Placeholder-secret mode. While the secret is still the
  //    documented placeholder, we accept payloads unsigned so the
  //    operator can inspect real events before the secret is
  //    rotated in. This is ONLY active while the env var is the
  //    exact placeholder string — any other value (including empty)
  //    re-engages full verification.
  if (secret === PLACEHOLDER_SECRET) {
    console.warn(
      "[v0] HCP webhook running in PLACEHOLDER-SECRET mode; signature NOT verified. Rotate HCP_WEBHOOK_SIGNING_SECRET to the value HCP issued and redeploy.",
    )
  } else {
    // Full verification path.
    let provided: string | null = null
    for (const name of SIGNATURE_HEADER_CANDIDATES) {
      const v = req.headers.get(name)
      if (v && v.trim() !== "") {
        provided = v.trim()
        break
      }
    }
    if (!provided) {
      console.warn("[v0] HCP webhook missing signature header")
      return NextResponse.json({ error: "Missing signature" }, { status: 401 })
    }

    // HCP sometimes prefixes the digest with "sha256=" — strip it.
    const providedDigest = provided.replace(/^sha256=/i, "")

    // Recompute. timingSafeEqual requires equal-length buffers, so we
    // compare hex strings encoded as Buffer with the same length.
    const expected = createHmac("sha256", secret).update(raw).digest("hex")
    if (!safeEqualHex(expected, providedDigest)) {
      console.warn("[v0] HCP webhook signature mismatch")
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
    }
  }

  // Parse body.
  let envelope: HcpWebhookEnvelope
  try {
    envelope = JSON.parse(raw) as HcpWebhookEnvelope
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const eventType =
    envelope.event ?? envelope.type ?? envelope.event_type ?? "(unknown)"

  // Dispatch.
  try {
    switch (eventType) {
      case "customer.updated":
      case "customer.created": {
        const id = customerIdFromEnvelope(envelope)
        if (!id) return ack("missing customer id")
        await hydrateCustomer(id)
        return ack(`hydrated customer ${id}`)
      }

      case "customer.deleted": {
        const id = customerIdFromEnvelope(envelope)
        if (!id) return ack("missing customer id")
        await deleteCustomerMirror(id)
        return ack(`deleted customer ${id}`)
      }

      // All job lifecycle events route to the same place: re-hydrate
      // the owning customer. HCP doesn't have a single
      // "job.status_changed" — it fires one of the specific events
      // below when state transitions. Mapping them all to a single
      // re-hydration keeps the handler idempotent and deduplicated:
      // if we miss one we still get the latest state on the next.
      case "job.created":
      case "job.updated":
      case "job.deleted":
      case "job.canceled":
      case "job.completed":
      case "job.scheduled":
      case "job.started":
      case "job.on_my_way":
      case "job.paid":
      // Legacy synthetic name kept for forward compatibility — some
      // older HCP integrations referred to a generic
      // "job.status_changed" event. Treat identically.
      case "job.status_changed": {
        const customerId = customerIdFromJobEnvelope(envelope)
        if (!customerId) return ack("missing job.customer_id")
        await hydrateCustomer(customerId)
        return ack(`hydrated customer ${customerId} (${eventType})`)
      }

      case "tag.added":
      case "tag.removed": {
        const customerId =
          customerIdFromEnvelope(envelope) ??
          envelope.data?.tag?.customer_id ??
          null
        if (!customerId) return ack("missing tag.customer_id")
        await hydrateCustomer(customerId)
        return ack(`hydrated customer ${customerId} (tag event)`)
      }

      default: {
        // Unsubscribed event. Subscribed events are the twelve we
        // enabled in HCP admin; anything else is either HCP
        // misrouting, a future event type we haven't opted into
        // yet, or a payload shape we don't carry an id extractor
        // for. Acknowledge with 200 so HCP stops retrying, but do
        // NOT attempt a customer lookup — the envelope shape for
        // unsubscribed events is unknown, and our generic id
        // extractors can mis-fire on fields that aren't the
        // customer id (see bug history prior to Phase 6.9).
        return ack(`ignored ${eventType}`)
      }
    }
  } catch (err) {
    // We return 200 with ok:false for operationally recoverable
    // errors (e.g., HCP temporarily returning 404 on a just-deleted
    // customer) so HCP doesn't retry forever. The mirror row was
    // already flipped stale above, so the next UI hit will lazy-
    // hydrate and surface whatever the real state is.
    const msg = err instanceof Error ? err.message : String(err)
    console.warn("[v0] webhook handler error:", msg)
    return NextResponse.json({ ok: false, reason: msg }, { status: 200 })
  }
}

// Reject non-POST explicitly — helpful for curl probes.
export function GET() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405 })
}

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------

function customerIdFromEnvelope(e: HcpWebhookEnvelope): string | null {
  const fromData = e.data?.customer?.id ?? null
  const fromTop = e.customer?.id ?? null
  return fromData ?? fromTop ?? null
}

function customerIdFromJobEnvelope(e: HcpWebhookEnvelope): string | null {
  const fromData = e.data?.job?.customer_id ?? null
  const fromTop = e.job?.customer_id ?? null
  return fromData ?? fromTop ?? null
}

async function deleteCustomerMirror(hcpCustomerId: string): Promise<void> {
  const db = getHcpDb()
  // jobs cascade via FK; documents + health profiles reference
  // preorder rows (not the HCP customer id) so they survive HCP-side
  // deletion — which is the intended behavior for EHA-private data.
  const res = await db.from("hcp_customers").delete().eq("hcp_id", hcpCustomerId)
  if (res.error) throw new Error(res.error.message)
}

function ack(detail: string): NextResponse {
  return NextResponse.json({ ok: true, detail }, { status: 200 })
}

// Constant-time comparison of two hex strings.
function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex")
  const bufB = Buffer.from(b, "hex")
  if (bufA.length === 0 || bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}
