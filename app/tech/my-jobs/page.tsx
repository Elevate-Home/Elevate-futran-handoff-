/**
 * Phase 7.5 — /tech/my-jobs
 *
 * Real list of the caller's assigned HCP jobs, grouped client-side
 * into Today / Upcoming / Unscheduled / Recent. Gated by the
 * /tech/* layout's withSection("tech","view") requirement.
 */
import { TechMyJobsPage } from "@/components/tech/tech-my-jobs-page"

export default function MyJobsPage() {
  return (
    <div className="px-4 py-5 md:px-6">
      <TechMyJobsPage />
    </div>
  )
}
