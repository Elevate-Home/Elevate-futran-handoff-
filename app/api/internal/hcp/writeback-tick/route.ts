// app/api/internal/hcp/writeback-tick/route.ts
//
// External trigger for the HCP writeback worker. Three invocation
// paths use this single endpoint:
//
//   1. Vercel Cron (primary) — configured in vercel.json. Vercel
//      signs the request with `Authorization: Bearer ${CRON_SECRET}`.
//   2. Admin "Run now" button — the server action calls the worker
//      directly (lib/hcp/writeback.ts → processWritebackBatch), so
//      that path never actually hits this route. Having it here
//      anyway gives us a uniform surface for external schedulers.
//   3. External scheduler (Upstash QStash, Inngest, etc.) — same
//      Authorization header contract, same response shape. No code
//      changes needed on this side to swap in a different trigger.
//
// The route intentionally does NOT use Next.js cache — the worker is
// a mutation, not a read.
//
// Response shape is stable and documented so external schedulers can
// log tick summaries for alerting:
//
//   200 { ok: true, result: { claimed, completed, failed, deferred,
//                             skipped_reason? } }
//   401 { ok: false, error: "unauthorized" }
//   500 { ok: false, error: string }

import { NextResponse } from "next/server"
import { processWritebackBatch } from "@/lib/hcp/writeback"

export const dynamic = "force-dynamic"

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    // Fail-closed. If the secret isn't configured, refuse to run —
    // better to have a silent cron than an un-gated worker endpoint.
    console.error(
      "[v0] writeback-tick: CRON_SECRET not configured; refusing to run.",
    )
    return false
  }
  const header = req.headers.get("authorization") ?? ""
  // Accept both "Bearer <secret>" (Vercel Cron, most schedulers) and
  // raw `<secret>` (some older cron services).
  if (header === `Bearer ${secret}`) return true
  if (header === secret) return true
  return false
}

export async function POST(req: Request): Promise<Response> {
  if (!authorized(req)) {
    return NextResponse.json(
      { ok: false, error: "unauthorized" },
      { status: 401 },
    )
  }

  try {
    const result = await processWritebackBatch()
    return NextResponse.json({ ok: true, result })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error("[v0] writeback-tick: worker threw:", message)
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500 },
    )
  }
}

// Vercel Cron sends GET by default. Support both verbs so we don't
// have to fight the platform's defaults — behavior is identical.
export async function GET(req: Request): Promise<Response> {
  return POST(req)
}
