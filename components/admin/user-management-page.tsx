"use client"

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  listUsers,
  listErrorLogs,
  type AdminUserRow,
  type ErrorLogRow,
} from "@/app/actions/admin"
import { AdminUserTable } from "./admin-user-table"
import { AdminEditUserDialog } from "./admin-edit-user-dialog"
import { AdminCreateUserDialog } from "./admin-create-user-dialog"
import { AdminErrorLogs } from "./admin-error-logs"
import { UserDetailDrawer } from "./user-detail-drawer"
import {
  AdminFilters,
  DEFAULT_USER_FILTERS,
  type UserFilterState,
} from "./admin-filters"
import { AdminBulkActions } from "./admin-bulk-actions"
import { downloadCsv } from "@/lib/admin/csv"
import { normalizeTier } from "@/lib/tier-label"
import { Users, AlertTriangle, UserPlus, Download, EyeOff, Eye } from "lucide-react"

type Tab = "users" | "errors"

type Props = {
  initialUsers: AdminUserRow[]
  initialUsersError: string | null
  initialLogs: ErrorLogRow[]
  initialLogsError: string | null
  /**
   * Set of user IDs that have at least one preorder row (by user_id match
   * OR by email). Computed on the server so the client doesn't need to
   * refetch preorders just to filter on "has preorder". Accepts an Array
   * over the wire to keep the RSC → client boundary JSON-serializable.
   */
  userIdsWithPreorder: string[]
  emailsWithPreorder: string[]
}

/**
 * /admin/users page container.
 *
 * Owns all client state for the expanded User Management surface:
 *   - current tab (users vs error logs)
 *   - cached user & log lists + refetch
 *   - filter state + derived filtered list
 *   - row selection set (for bulk actions)
 *   - detail drawer + edit dialog + create dialog
 *
 * Read data through the existing server actions (listUsers, listErrorLogs)
 * so the admin gate re-runs on every refresh. All writes delegate to the
 * existing admin actions + dialogs; we only add the orchestration layer.
 *
 * Query-param hooks:
 *   ?create=1  → open the Create User dialog on mount (wired from Dashboard quick action)
 *   ?export=1  → immediately trigger a full-users CSV download on mount (wired from Dashboard)
 */
export function UserManagementPage({
  initialUsers,
  initialUsersError,
  initialLogs,
  initialLogsError,
  userIdsWithPreorder,
  emailsWithPreorder,
}: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()

  const [tab, setTab] = useState<Tab>("users")
  const [users, setUsers] = useState<AdminUserRow[]>(initialUsers)
  const [logs, setLogs] = useState<ErrorLogRow[]>(initialLogs)
  const [usersError, setUsersError] = useState<string | null>(initialUsersError)
  const [logsError, setLogsError] = useState<string | null>(initialLogsError)
  const [, startRefresh] = useTransition()

  const [filters, setFilters] = useState<UserFilterState>(DEFAULT_USER_FILTERS)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  // Staff-visibility toggle. Default off: the initial server fetch in
  // app/admin/users/page.tsx intentionally excludes tier IN ('admin',
  // 'employee') so this page reads as "Consumer accounts" by default.
  // Employees and admins have their own management surfaces
  // (/admin/employees + the Admin Controls page) so surfacing them
  // here mixes consumer operations (credits, Happy Number, preorders)
  // with staff operations (permissions, linked auth user) that belong
  // in the other view.
  //
  // Flipping this to true triggers a refetch via listUsers({ includeStaff:
  // true }) so the admin can still inspect a staff row's profile when
  // needed (e.g. debugging a specific employee's own consumer account).
  const [showStaff, setShowStaff] = useState(false)

  const [drawerUser, setDrawerUser] = useState<AdminUserRow | null>(null)
  const [editingUser, setEditingUser] = useState<AdminUserRow | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  // Preorder-lookup sets (stable memo reference).
  const preorderUserIdSet = useMemo(
    () => new Set(userIdsWithPreorder),
    [userIdsWithPreorder],
  )
  const preorderEmailSet = useMemo(
    () => new Set(emailsWithPreorder.map((e) => e.toLowerCase())),
    [emailsWithPreorder],
  )

  // ---- Query param side-effects (run once on mount) --------------------
  useEffect(() => {
    if (searchParams.get("create") === "1") {
      setCreateOpen(true)
      // Strip the param so re-opening the page fresh doesn't re-trigger.
      router.replace("/admin/users")
    } else if (searchParams.get("export") === "1") {
      exportAllUsersCsv(initialUsers)
      router.replace("/admin/users")
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const refresh = useCallback(() => {
    startRefresh(async () => {
      // Re-fetch honors the current toggle. We don't re-fetch logs on
      // every toggle flip because error logs are independent of the
      // staff filter — that's a sibling tab with its own concerns.
      const [u, l] = await Promise.all([
        listUsers({ includeStaff: showStaff }),
        listErrorLogs(100),
      ])
      if (u.success) {
        setUsers(u.data)
        setUsersError(null)
      } else {
        setUsersError(u.error)
      }
      if (l.success) {
        setLogs(l.data)
        setLogsError(null)
      } else {
        setLogsError(l.error)
      }
    })
  }, [showStaff])

  // Refetch users whenever the staff toggle changes. We intentionally
  // DON'T call refresh() (which also refetches error logs) — only the
  // user list actually depends on the flag. Skipping the initial mount
  // (when showStaff is its default false) preserves the server-rendered
  // initialUsers payload, so the first paint is fully populated without
  // an immediate network round-trip.
  const didInitRef = useRef(false)
  useEffect(() => {
    if (!didInitRef.current) {
      didInitRef.current = true
      return
    }
    let cancelled = false
    startRefresh(async () => {
      const u = await listUsers({ includeStaff: showStaff })
      if (cancelled) return
      if (u.success) {
        setUsers(u.data)
        setUsersError(null)
      } else {
        setUsersError(u.error)
      }
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showStaff])

  // ---- Client-side filter pipeline ------------------------------------
  const filteredUsers = useMemo(() => {
    const { tiers, creditsMin, creditsMax, createdFrom, createdTo, hasPreorder } = filters
    const min = creditsMin === "" ? null : Number(creditsMin)
    const max = creditsMax === "" ? null : Number(creditsMax)
    const fromMs = createdFrom ? new Date(createdFrom + "T00:00:00").getTime() : null
    // Include the entire "to" day by advancing to end-of-day.
    const toMs = createdTo ? new Date(createdTo + "T23:59:59").getTime() : null

    return users.filter((u) => {
      // Normalize the row's tier so legacy 'vip' rows match the 'paid'
      // chip — otherwise clicking "VIP (Paid)" would hide paying customers
      // who haven't been migrated yet.
      if (tiers.length > 0 && !tiers.includes(normalizeTier(u.tier))) return false
      const credits = u.credits ?? 0
      if (min !== null && credits < min) return false
      if (max !== null && credits > max) return false
      if (fromMs !== null || toMs !== null) {
        const t = u.created_at ? new Date(u.created_at).getTime() : null
        if (t === null) return false
        if (fromMs !== null && t < fromMs) return false
        if (toMs !== null && t > toMs) return false
      }
      if (hasPreorder !== "any") {
        const hasIt =
          preorderUserIdSet.has(u.id) ||
          (u.email ? preorderEmailSet.has(u.email.toLowerCase()) : false)
        if (hasPreorder === "yes" && !hasIt) return false
        if (hasPreorder === "no" && hasIt) return false
      }
      return true
    })
  }, [users, filters, preorderUserIdSet, preorderEmailSet])

  const hasActiveFilters =
    filters.tiers.length > 0 ||
    filters.creditsMin !== "" ||
    filters.creditsMax !== "" ||
    filters.createdFrom !== "" ||
    filters.createdTo !== "" ||
    filters.hasPreorder !== "any"

  // Selected rows, derived from the live user list so deletions clear
  // stale IDs automatically.
  const selectedRows = useMemo(
    () => users.filter((u) => selectedIds.has(u.id)),
    [users, selectedIds],
  )

  function exportAllUsersCsv(rows: AdminUserRow[]) {
    downloadCsv(
      rows,
      [
        { label: "ID", value: (r) => r.id },
        { label: "Email", value: (r) => r.email ?? "" },
        { label: "Full name", value: (r) => r.full_name ?? "" },
        { label: "Tier", value: (r) => r.tier ?? "" },
        { label: "Phone", value: (r) => r.phone ?? "" },
        { label: "Credits", value: (r) => r.credits ?? 0 },
        { label: "Happy number", value: (r) => r.happy_number ?? "" },
        { label: "Created at", value: (r) => r.created_at ?? "" },
        { label: "Last sign-in", value: (r) => r.last_sign_in_at ?? "" },
      ],
      `elevate-users-${new Date().toISOString().slice(0, 10)}.csv`,
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Page-level actions */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            {showStaff ? "All accounts (including staff)" : "Consumer accounts"}
          </h2>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {showStaff
              ? "Showing free + paid + employees + admins. Employee permissions live in Employee Access."
              : "Staff (employees + admins) are hidden by default. Click \u201CShowing staff\u201D to include them."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/*
            Staff visibility toggle. Flipping it triggers the effect
            in the useEffect above which re-fetches listUsers({
            includeStaff: !prev }) so the table re-populates with
            (or without) admin + employee rows. Using an aria-pressed
            button instead of a checkbox because the interaction is
            single-click and matches the visual weight of the other
            header controls.
          */}
          <button
            type="button"
            aria-pressed={showStaff}
            onClick={() => setShowStaff((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
              showStaff
                ? "border-primary/60 bg-primary/10 text-primary"
                : "border-border/60 text-muted-foreground hover:text-foreground hover:bg-secondary"
            }`}
            title={
              showStaff
                ? "Hide admin + employee accounts from this list"
                : "Show admin + employee accounts alongside consumers"
            }
          >
            {showStaff ? <Eye size={13} /> : <EyeOff size={13} />}
            {showStaff ? "Showing staff" : "Consumers only"}
          </button>
          <button
            type="button"
            onClick={() => exportAllUsersCsv(filteredUsers)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border/60 text-xs font-medium text-foreground hover:bg-secondary transition-colors"
          >
            <Download size={13} />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity"
          >
            <UserPlus size={13} />
            New user
          </button>
        </div>
      </div>

      {/* Tab switcher */}
      <nav>
        <div className="inline-flex rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm p-1">
          <TabButton
            active={tab === "users"}
            onClick={() => setTab("users")}
            icon={<Users size={14} />}
            label={`Users (${users.length})`}
          />
          <TabButton
            active={tab === "errors"}
            onClick={() => setTab("errors")}
            icon={<AlertTriangle size={14} />}
            label={`Error logs (${logs.length})`}
          />
        </div>
      </nav>

      {tab === "users" ? (
        <div className="flex flex-col gap-4">
          <AdminFilters
            value={filters}
            onChange={setFilters}
            hasActiveFilters={hasActiveFilters}
          />

          {usersError && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs leading-relaxed text-destructive"
            >
              <div className="font-semibold mb-0.5">Could not load users</div>
              <div className="text-destructive/90 break-words">{usersError}</div>
            </div>
          )}

          <AdminUserTable
            users={filteredUsers}
            onRowClick={(u) => setDrawerUser(u)}
            selectable
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
          />

          <AdminBulkActions
            selected={selectedRows}
            onClear={() => setSelectedIds(new Set())}
            onChanged={refresh}
          />
        </div>
      ) : (
        <AdminErrorLogs logs={logs} error={logsError} onChanged={refresh} />
      )}

      {/* Detail drawer */}
      <UserDetailDrawer
        user={drawerUser}
        open={!!drawerUser}
        onClose={() => setDrawerUser(null)}
        onChanged={refresh}
        onEdit={(u) => {
          setDrawerUser(null)
          setEditingUser(u)
        }}
      />

      {/* Existing full edit dialog, reused untouched */}
      {editingUser && (
        <AdminEditUserDialog
          user={editingUser}
          open={!!editingUser}
          onOpenChange={(v) => !v && setEditingUser(null)}
          onSaved={() => {
            setEditingUser(null)
            refresh()
          }}
        />
      )}

      <AdminCreateUserDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={() => {
          setCreateOpen(false)
          refresh()
        }}
      />
    </div>
  )
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
        active
          ? "bg-primary text-primary-foreground"
          : "text-muted-foreground hover:text-foreground hover:bg-secondary/50"
      }`}
    >
      {icon}
      {label}
    </button>
  )
}
