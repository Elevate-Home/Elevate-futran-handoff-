import { redirect } from "next/navigation"
import { AdminGateError, requireSectionAccess } from "@/lib/admin-guard"
import { TechAppShell } from "@/components/tech/tech-app-shell"

// Phase 7.5 — scoped dark field-visibility theme. Importing from
// a route-group layout is the idiomatic Next.js way to ship CSS
// that applies only under this subtree.
import "./tech-field-theme.css"

/**
 * Shared chrome for every /tech/* route.
 *
 * Trust boundary:
 *   The whole tree is gated by requireSectionAccess("tech","view")
 *   from lib/admin-guard.ts, which lets two classes through:
 *
 *     1. public.users.tier = 'admin'         → bypass (override view).
 *     2. Active linked employee row whose
 *        employee_permissions.(tech) is      → normal tech access.
 *        'view' or higher.
 *
 *   Any other viewer is redirected to / — same bounce pattern used by
 *   /admin/layout.tsx. Individual pages and server actions still
 *   re-gate; a layout is never the sole check.
 *
 * Identity lookup:
 *   We resolve the display name/email here so the shell doesn't need
 *   its own round-trip. Reusing the admin client that requireSection
 *   already built saves a second service-role instantiation.
 */
export default async function TechLayout({
  children,
}: {
  children: React.ReactNode
}) {
  let ctx: Awaited<ReturnType<typeof requireSectionAccess>>
  try {
    ctx = await requireSectionAccess("tech", "view")
  } catch (err) {
    if (err instanceof AdminGateError) redirect("/")
    throw err
  }

  const { data: profile } = await ctx.admin
    .from("users")
    .select("full_name")
    .eq("id", ctx.userId)
    .maybeSingle()

  return (
    <TechAppShell
      identityName={(profile?.full_name as string | null) ?? null}
      identityEmail={ctx.userEmail}
      isAdminOverride={ctx.tier === "admin"}
    >
      {children}
    </TechAppShell>
  )
}

// Same directive as /admin — the tech gate MUST run on every request.
// Caching the layout would let a revoked tech continue hitting /tech
// until their cache expired.
export const dynamic = "force-dynamic"
