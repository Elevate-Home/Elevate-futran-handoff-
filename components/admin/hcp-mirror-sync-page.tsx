"use client"

/**
 * /admin/controls/hcp-sync — inbound HCP → EHA mirror operations.
 *
 * Split out of the Write-back Queue page in Phase 6.9 because the
 * two surfaces are semantically inverse: this one deals with
 * inbound hydration (HCP state pulled into EHA), the queue deals
 * with outbound writes (EHA state pushed to HCP). Bundling them
 * hid that distinction.
 *
 * Content:
 *   1. Mirror backfill  — hydrate paid-preorder HCP customers into
 *                          the local mirror, a batch at a time.
 *   2. Writeback dry-run — pre-flight the outbound queue against
 *                          its per-kind payload contracts before
 *                          the Phase 7 worker turns on. This logically
 *                          sits closer to the queue, but it's a
 *                          sync/hygiene operation and having a single
 *                          "sync operations" page is clearer than
 *                          scattering it across two routes.
 *
 * Phase 7+ will add: per-customer re-hydrate, webhook-event viewer,
 * mirror-freshness sweep. Those slots belong on this page.
 */

import { HcpBackfillPanel } from "./hcp-backfill-panel"
import { HcpWorkerControlPanel } from "./hcp-worker-control-panel"
import { HcpWritebackDryRunPanel } from "./hcp-writeback-dry-run-panel"

export function HcpMirrorSyncPage() {
  return (
    <div className="flex min-h-screen flex-col gap-6 px-4 py-6 md:px-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          HCP Mirror Sync
        </h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Inbound hydration, outbound pre-flight, and worker control
          for the Housecall Pro integration. Re-runnable; all actions
          here are idempotent or read-only.
        </p>
      </div>

      {/*
        Worker first — it's the most consequential surface on the page.
        Backfill and dry-run are hygiene operations; the kill switch is
        a live policy control that should be visible without scrolling.
      */}
      <HcpWorkerControlPanel />
      <HcpBackfillPanel />
      <HcpWritebackDryRunPanel />
    </div>
  )
}
