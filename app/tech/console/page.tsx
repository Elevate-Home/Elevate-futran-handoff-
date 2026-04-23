import { TechConsolePage } from "@/components/tech/tech-console-page"

/**
 * Tech Console — Phase 7C live surface.
 *
 * The layout at app/tech/layout.tsx handles the section-level gate
 * (requireSectionAccess("tech", "view")) and mounts the shared tech
 * shell (header + bottom nav). This page just mounts the orchestrator
 * client component, which owns its own state and server-action calls.
 *
 * We keep this a thin server entry so Next.js can statically prerender
 * whatever RSC scaffolding it wants around the client tree without
 * pulling the tech console's stateful logic into the server bundle.
 */
export default function Page() {
  return <TechConsolePage />
}
