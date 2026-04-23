import { getTechJobDetail } from "@/app/actions/tech-jobs"
import { TechJobDetailPage } from "@/components/tech/tech-job-detail-page"

/**
 * Phase 7E — /tech/jobs/[id]
 *
 * Route structure:
 *   - Server component: awaits params, pre-fetches the job detail
 *     on the server so the first paint is fully populated (slow
 *     cell connections punish client-only shells).
 *   - The tech layout already enforces requireSectionAccess("tech",
 *     "view"); getTechJobDetail re-checks the same gate at the
 *     action boundary, so any direct POST / refetch is also
 *     protected.
 *
 * Error handling:
 *   - We let the action's "Job not found" / "No matched preorder"
 *     errors surface as an in-page empty state rather than a 404,
 *     so the tech keeps the app shell (bottom nav + header) and
 *     can navigate out with one tap. A true 404 would log them
 *     to marketing pages on most configs, which is strictly worse
 *     UX for a field user.
 */
export default async function TechJobDetailRoute({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const res = await getTechJobDetail(id)
  const initial = res.success ? res.data : null
  const initialError = res.success ? null : res.error

  return (
    <TechJobDetailPage
      hcpJobId={id}
      initial={initial}
      initialError={initialError}
    />
  )
}
