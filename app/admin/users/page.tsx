import { redirect } from "next/navigation"
import { requireAdmin, AdminGateError } from "@/lib/admin-guard"
import {
  listUsers,
  listErrorLogs,
  listPreorderOwnerKeys,
} from "@/app/actions/admin"
import { UserManagementPage } from "@/components/admin/user-management-page"

/**
 * /admin/users — expanded User Management.
 *
 * Extends the current beta users screen with filter chips, row-click
 * detail drawer, bulk actions, and CSV export. Reuses every existing
 * dialog (create, edit, error logs) without modification.
 *
 * Pre-fetches users + error logs + preorder-owner keys in parallel so
 * the initial render is fully populated with no client waterfall.
 */
export default async function AdminUsersPage() {
  try {
    await requireAdmin()
  } catch (err) {
    if (err instanceof AdminGateError) redirect("/")
    throw err
  }

  const [usersRes, logsRes, preorderKeysRes] = await Promise.all([
    listUsers(),
    listErrorLogs(100),
    listPreorderOwnerKeys(),
  ])

  return (
    <UserManagementPage
      initialUsers={usersRes.success ? usersRes.data : []}
      initialUsersError={usersRes.success ? null : usersRes.error}
      initialLogs={logsRes.success ? logsRes.data : []}
      initialLogsError={logsRes.success ? null : logsRes.error}
      userIdsWithPreorder={
        preorderKeysRes.success ? preorderKeysRes.data.userIds : []
      }
      emailsWithPreorder={
        preorderKeysRes.success ? preorderKeysRes.data.emails : []
      }
    />
  )
}
