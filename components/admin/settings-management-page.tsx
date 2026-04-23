"use client"

import { useEffect, useState, useTransition } from "react"
import { Palette, LifeBuoy, Scale, Bell, RefreshCw } from "lucide-react"
import {
  listAdminSettings,
} from "@/app/actions/admin-settings"
import {
  ADMIN_SETTING_KEYS,
  DEFAULT_BRANDING,
  DEFAULT_LEGAL,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_SUPPORT,
  type AdminSettingKey,
  type AdminSettingRow,
  type BrandingSettingValue,
  type LegalSettingValue,
  type NotificationsSettingValue,
  type SupportSettingValue,
} from "@/lib/admin/settings-types"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { SettingsBrandingTab } from "./settings-branding-tab"
import { SettingsSupportTab } from "./settings-support-tab"
import { SettingsLegalTab } from "./settings-legal-tab"
import { SettingsNotificationsTab } from "./settings-notifications-tab"

/**
 * Orchestrator for /admin/settings. Loads all 4 setting bundles
 * once, then hands each tab its slice. Each tab manages its own
 * dirty-state and calls back into refresh() after a successful save
 * so the in-memory `byKey` map stays consistent.
 *
 * If a row is missing for a key (first-run / never-saved), the tab
 * falls back to the typed default from settings-types.ts. Saving
 * that default is what creates the row.
 */
export function SettingsManagementPage() {
  const [byKey, setByKey] = useState<Record<string, AdminSettingRow>>({})
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isLoading, startLoad] = useTransition()

  const refresh = () => {
    startLoad(async () => {
      setErrorMsg(null)
      const res = await listAdminSettings()
      if (!res.success) {
        setErrorMsg(res.error)
        return
      }
      const map: Record<string, AdminSettingRow> = {}
      for (const r of res.data) map[r.key] = r
      setByKey(map)
    })
  }

  useEffect(() => {
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const branding =
    (byKey.branding?.value as unknown as BrandingSettingValue | undefined) ??
    DEFAULT_BRANDING
  const support =
    (byKey.support?.value as unknown as SupportSettingValue | undefined) ??
    DEFAULT_SUPPORT
  const legal =
    (byKey.legal?.value as unknown as LegalSettingValue | undefined) ??
    DEFAULT_LEGAL
  const notifications =
    (byKey.notifications?.value as unknown as NotificationsSettingValue | undefined) ??
    DEFAULT_NOTIFICATIONS

  return (
    <div className="flex min-h-screen flex-col gap-6 px-4 py-6 md:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Settings
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Site-wide configuration for branding, support, legal, and
            internal notifications.
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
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

      <Tabs defaultValue="branding">
        <TabsList className="w-full justify-start gap-1 overflow-x-auto">
          <TabsTrigger value="branding" className="gap-1.5">
            <Palette size={12} />
            Branding
          </TabsTrigger>
          <TabsTrigger value="support" className="gap-1.5">
            <LifeBuoy size={12} />
            Support
          </TabsTrigger>
          <TabsTrigger value="legal" className="gap-1.5">
            <Scale size={12} />
            Legal
          </TabsTrigger>
          <TabsTrigger value="notifications" className="gap-1.5">
            <Bell size={12} />
            Notifications
          </TabsTrigger>
        </TabsList>

        <TabsContent value="branding" className="mt-4">
          <SettingsBrandingTab value={branding} onSaved={refresh} />
        </TabsContent>
        <TabsContent value="support" className="mt-4">
          <SettingsSupportTab value={support} onSaved={refresh} />
        </TabsContent>
        <TabsContent value="legal" className="mt-4">
          <SettingsLegalTab value={legal} onSaved={refresh} />
        </TabsContent>
        <TabsContent value="notifications" className="mt-4">
          <SettingsNotificationsTab value={notifications} onSaved={refresh} />
        </TabsContent>
      </Tabs>

      <p className="text-[11px] text-muted-foreground">
        Known setting keys: {ADMIN_SETTING_KEYS.join(", ")}. Each saves
        independently into <code className="rounded bg-muted px-1">admin_settings</code>{" "}
        and writes a row to <code className="rounded bg-muted px-1">admin_config_audit</code>.
      </p>
    </div>
  )
}

// Helper exported for the per-tab forms — silences unused-var lint
// while keeping the mapping discoverable in one place.
export const SETTINGS_KEY_MAP: Record<AdminSettingKey, true> = {
  branding: true,
  support: true,
  legal: true,
  notifications: true,
}
