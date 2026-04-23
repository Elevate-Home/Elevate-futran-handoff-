"use client"

import { useCallback, useEffect, useState, useTransition } from "react"
import Link from "next/link"
import {
  Flag,
  Layers,
  ShieldAlert,
  Sliders,
  RefreshCw,
  ArrowUpRight,
  Send,
  Database,
} from "lucide-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  getAdminControlsStats,
  listFeatureFlags,
  listTierEntitlements,
  getAppConfig,
} from "@/app/actions/admin-config"
import type {
  AdminControlsStats,
  FeatureFlagRow,
  TierEntitlementRow,
  AppConfigRow,
} from "@/lib/admin/config-types"
import { ControlsStatsStrip } from "./controls-stats-strip"
import { FeatureFlagsTable } from "./feature-flags-table"
import { TierEntitlementsEditor } from "./tier-entitlements-editor"
import { MaintenanceModePanel } from "./maintenance-mode-panel"
import { AppConfigPanel } from "./app-config-panel"

/**
 * Top-level orchestrator for /admin/controls.
 *
 * Loads the 4 primary data streams in parallel on mount and any
 * refresh, then hands each slice down into a dedicated tab component.
 * Each tab component receives a shared `onMutated` callback that
 * triggers a full reload so stats + every tab stay in sync after any
 * write.
 */
export function ControlsManagementPage() {
  const [stats, setStats] = useState<AdminControlsStats | null>(null)
  const [flags, setFlags] = useState<FeatureFlagRow[]>([])
  const [entitlements, setEntitlements] = useState<TierEntitlementRow[]>([])
  const [cfg, setCfg] = useState<AppConfigRow | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isLoading, startLoad] = useTransition()

  const load = useCallback(() => {
    startLoad(async () => {
      setErrorMsg(null)
      const [s, f, e, c] = await Promise.all([
        getAdminControlsStats(),
        listFeatureFlags(),
        listTierEntitlements(),
        getAppConfig(),
      ])

      if (s.success) setStats(s.data)
      else setErrorMsg(s.error)

      if (f.success) setFlags(f.data)
      if (e.success) setEntitlements(e.data)
      if (c.success) setCfg(c.data)
    })
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="flex min-h-screen flex-col gap-6 px-4 py-6 md:px-6">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Admin Controls</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Feature flags, tier entitlements, maintenance mode, and operational config.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw size={12} className={isLoading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          {errorMsg}
        </div>
      )}

      <ControlsStatsStrip stats={stats} isLoading={isLoading} />

      {/*
       * Phase 6 surface links. HCP integration pages are operationally
       * distinct from the controls tabs above (flags / entitlements are
       * EHA-side policy; these are HCP plumbing), so they live at their
       * own sub-routes. Linking here is the main discoverability path
       * until Phase 7 widens the nav.
       *
       * Split into two surfaces as of Phase 6.9:
       *   - HCP Mirror Sync  — inbound (HCP → EHA mirror + dry-run)
       *   - HCP Writeback Queue — outbound (EHA → HCP; worker live, kill switch on Sync page)
       */}
      <div className="grid gap-3 md:grid-cols-2">
        <Link
          href="/admin/controls/hcp-sync"
          className="group flex items-center justify-between gap-3 rounded-lg border border-border bg-background/40 px-4 py-3 transition hover:border-primary/50 hover:bg-background/70"
        >
          <div className="flex items-center gap-3">
            <div className="rounded-md bg-primary/10 p-2 text-primary">
              <Database size={14} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                HCP Mirror Sync
              </p>
              <p className="text-xs text-muted-foreground">
                Inbound hydration &amp; outbound queue pre-flight.
              </p>
            </div>
          </div>
          <ArrowUpRight
            size={14}
            className="text-muted-foreground transition group-hover:text-foreground"
            aria-hidden="true"
          />
        </Link>

        <Link
          href="/admin/controls/hcp-writebacks"
          className="group flex items-center justify-between gap-3 rounded-lg border border-border bg-background/40 px-4 py-3 transition hover:border-primary/50 hover:bg-background/70"
        >
          <div className="flex items-center gap-3">
            <div className="rounded-md bg-primary/10 p-2 text-primary">
              <Send size={14} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                HCP Write-back Queue
              </p>
              <p className="text-xs text-muted-foreground">
                Outbound Housecall Pro operations. Worker is live —
                enable via HCP Sync kill switch.
              </p>
            </div>
          </div>
          <ArrowUpRight
            size={14}
            className="text-muted-foreground transition group-hover:text-foreground"
            aria-hidden="true"
          />
        </Link>
      </div>

      <Tabs defaultValue="flags" className="flex-1 gap-4">
        <TabsList className="w-full md:w-auto">
          <TabsTrigger value="flags" className="gap-1.5">
            <Flag size={14} />
            Feature Flags
          </TabsTrigger>
          <TabsTrigger value="entitlements" className="gap-1.5">
            <Layers size={14} />
            Entitlements
          </TabsTrigger>
          <TabsTrigger value="maintenance" className="gap-1.5">
            <ShieldAlert size={14} />
            Maintenance
          </TabsTrigger>
          <TabsTrigger value="config" className="gap-1.5">
            <Sliders size={14} />
            App Config
          </TabsTrigger>
        </TabsList>

        <TabsContent value="flags">
          <FeatureFlagsTable rows={flags} onMutated={load} />
        </TabsContent>
        <TabsContent value="entitlements">
          <TierEntitlementsEditor rows={entitlements} onMutated={load} />
        </TabsContent>
        <TabsContent value="maintenance">
          <MaintenanceModePanel cfg={cfg} onMutated={load} />
        </TabsContent>
        <TabsContent value="config">
          <AppConfigPanel cfg={cfg} onMutated={load} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
