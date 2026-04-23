"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import {
  ArrowLeft,
  Briefcase,
  CheckCircle2,
  ChevronRight,
  Crown,
  Info,
  Loader2,
  LogOut,
  Mail,
  Mic,
  Phone,
  ShieldCheck,
  Sparkles,
  User2,
  XCircle,
} from "lucide-react"

import { createClient } from "@/lib/supabase/client"
import { isPaidTier, formatTierLabel } from "@/lib/tier-label"
import {
  ACCESS_LEVEL_LABELS,
  SECTION_LABELS,
  type AccessLevel,
  type SectionKey,
  type TemplateKey,
} from "@/lib/admin/employee-types"

/**
 * Payload shape passed down from app/account/page.tsx.
 *
 * The two "kind" variants let the server decide which sections to
 * render without the client having to re-derive tier → sections. A
 * discriminated union also means TypeScript surfaces cases where we
 * forget to branch (e.g., accessing `permissions` on a consumer).
 */
export type AccountViewData =
  | {
      kind: "consumer"
      userId: string
      fullName: string | null
      email: string | null
      phone: string | null
      avatarUrl: string | null
      // Normalized to the canonical consumer tiers. The legacy `"vip"` DB
      // value is collapsed into `"paid"` by `normalizeTier` at the page
      // boundary (see app/account/page.tsx), so this view doesn't need to
      // carry the legacy variant.
      tier: "free" | "paid"
      commitSha: string | null
    }
  | {
      kind: "staff"
      userId: string
      fullName: string | null
      email: string | null
      phone: string | null
      avatarUrl: string | null
      tier: "admin" | "employee"
      jobTitle: string | null
      roleTemplate: TemplateKey | null
      roleLabel: string
      roleDescription: string
      permissions: Array<{ section: SectionKey; level: AccessLevel }>
      assignedActiveCount: number | null
      commitSha: string | null
      primaryConsoleHref: string
    }

export function AccountView({ data }: { data: AccountViewData }) {
  // NOTE: we branch on `data.kind === "staff"` inline rather than via a
  // hoisted `const isStaff = ...` boolean. TypeScript narrows the
  // discriminated union through the inline comparison but NOT through a
  // separately-declared boolean, so hoisting would force non-null
  // assertions on every staff-only child prop.
  const backHref =
    data.kind === "staff" ? data.primaryConsoleHref : "/"
  const backLabel =
    data.kind === "staff"
      ? data.tier === "admin"
        ? "Back to admin"
        : "Back to tech"
      : "Back"

  return (
    // Staff accounts live next to the dark tech shell; consumers live
    // in the default theme. We DON'T apply .tech-field here — this
    // page is intentionally neutral so both audiences land somewhere
    // consistent with the rest of their surface (bright for consumer,
    // default for staff since they hit it from the tech header).
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <Link
          href={backHref}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
          aria-label="Back"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span className="hidden sm:inline">{backLabel}</span>
        </Link>
        <h1 className="flex-1 truncate text-center text-base font-semibold leading-none tracking-tight">
          Account
        </h1>
        {/* Spacer so the title stays visually centered without JS. */}
        <div
          aria-hidden="true"
          className="h-[40px] w-[40px] sm:w-[110px]"
        />
      </header>

      <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-5 pb-16">
        <ProfileCard data={data} />

        {data.kind === "staff" ? (
          <>
            <RolePermissionsCard data={data} />
            <AssignedJobsCard data={data} />
            <AppInfoCard data={data} />
          </>
        ) : (
          <MembershipCard data={data} />
        )}

        <SignOutCard />
      </main>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Shared primitives                                                   */
/* ------------------------------------------------------------------ */

function SectionCard({
  title,
  icon,
  children,
}: {
  title: string
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="rounded-2xl border border-border bg-card">
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-muted text-muted-foreground">
          {icon}
        </span>
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      </header>
      <div className="p-4">{children}</div>
    </section>
  )
}

function InfoRow({
  icon,
  label,
  value,
  mono = false,
}: {
  icon: React.ReactNode
  label: string
  value: string | null | undefined
  mono?: boolean
}) {
  return (
    <div className="flex items-start gap-3 py-2">
      <span
        aria-hidden="true"
        className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center text-muted-foreground"
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        <p
          className={`mt-0.5 truncate text-sm text-foreground ${
            mono ? "font-mono" : ""
          } ${value ? "" : "italic text-muted-foreground"}`}
        >
          {value || "Not set"}
        </p>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Cards                                                               */
/* ------------------------------------------------------------------ */

function ProfileCard({ data }: { data: AccountViewData }) {
  const initials = (() => {
    const name = data.fullName?.trim()
    if (name) {
      const parts = name.split(/\s+/).slice(0, 2)
      return parts.map((p) => p[0]?.toUpperCase() ?? "").join("")
    }
    const email = data.email?.trim()
    if (email) return email[0]?.toUpperCase() ?? "U"
    return "U"
  })()

  return (
    <SectionCard title="Profile" icon={<User2 size={12} aria-hidden="true" />}>
      <div className="flex items-center gap-3 border-b border-border pb-4">
        {data.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={data.avatarUrl}
            alt=""
            className="h-12 w-12 flex-shrink-0 rounded-full border border-border object-cover"
          />
        ) : (
          <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full border border-border bg-muted text-sm font-semibold text-foreground">
            {initials}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold text-foreground">
            {data.fullName || "Unnamed account"}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {data.email || "No email on file"}
          </p>
        </div>
      </div>
      <div className="mt-1 flex flex-col divide-y divide-border">
        <InfoRow
          icon={<User2 size={14} aria-hidden="true" />}
          label="Full name"
          value={data.fullName}
        />
        <InfoRow
          icon={<Mail size={14} aria-hidden="true" />}
          label="Email"
          value={data.email}
        />
        <InfoRow
          icon={<Phone size={14} aria-hidden="true" />}
          label="Phone"
          value={data.phone}
        />
        {data.kind === "staff" && (
          <InfoRow
            icon={<Briefcase size={14} aria-hidden="true" />}
            label="Title"
            value={data.jobTitle}
          />
        )}
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        {data.kind === "staff"
          ? "Profile fields are managed by an admin. Request a change from your manager if something looks wrong."
          : "To update your profile, open Settings from the main app."}
      </p>
    </SectionCard>
  )
}

function RolePermissionsCard({
  data,
}: {
  // Narrow to the staff variant so TypeScript knows about permissions.
  data: Extract<AccountViewData, { kind: "staff" }>
}) {
  // Show only sections with non-'none' access to keep the list useful
  // on a phone screen. An expandable "Show all sections" surfaces the
  // full matrix for debugging.
  const [showAll, setShowAll] = useState(false)
  const visible = showAll
    ? data.permissions
    : data.permissions.filter((p) => p.level !== "none")

  return (
    <SectionCard
      title="Role & permissions"
      icon={<ShieldCheck size={12} aria-hidden="true" />}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
            data.tier === "admin"
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border bg-muted text-foreground"
          }`}
        >
          {data.tier === "admin" ? (
            <Crown size={11} aria-hidden="true" />
          ) : (
            <ShieldCheck size={11} aria-hidden="true" />
          )}
          {data.roleLabel}
        </span>
        {data.tier === "admin" && (
          <span className="text-[11px] text-muted-foreground">
            Platform admin
          </span>
        )}
      </div>

      <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
        {data.roleDescription}
      </p>

      {visible.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
          No sections granted. Ask an admin to assign a role template.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {visible.map((p) => (
            <li
              key={p.section}
              className="flex items-center justify-between py-2 text-xs"
            >
              <span className="font-medium text-foreground">
                {SECTION_LABELS[p.section]}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  p.level === "none"
                    ? "bg-muted text-muted-foreground"
                    : p.level === "admin"
                      ? "bg-primary/15 text-primary"
                      : "bg-secondary text-secondary-foreground"
                }`}
              >
                {ACCESS_LEVEL_LABELS[p.level]}
              </span>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setShowAll((v) => !v)}
        className="mt-3 text-xs font-medium text-primary underline-offset-2 hover:underline"
      >
        {showAll ? "Hide sections with no access" : "Show all sections"}
      </button>
    </SectionCard>
  )
}

function AssignedJobsCard({
  data,
}: {
  data: Extract<AccountViewData, { kind: "staff" }>
}) {
  const count = data.assignedActiveCount
  return (
    <SectionCard
      title="My jobs"
      icon={<Briefcase size={12} aria-hidden="true" />}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-2xl font-semibold tabular-nums text-foreground">
            {count === null ? "—" : count}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {count === null
              ? "Assignment data unavailable"
              : count === 1
                ? "Job assigned to you"
                : "Jobs assigned to you"}
          </p>
        </div>
        <Link
          href="/tech/my-jobs"
          className="inline-flex min-h-[40px] items-center gap-1 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
        >
          Open My Jobs
          <ChevronRight size={14} aria-hidden="true" />
        </Link>
      </div>
      {count === null && (
        <p className="mt-3 rounded-lg border border-dashed border-border p-2.5 text-[11px] leading-relaxed text-muted-foreground">
          Could not read the assignment table. If this persists, ask an
          admin to run the job_assignments migration.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href="/tech/console"
          className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-foreground hover:bg-muted"
        >
          Tech Console
          <ChevronRight size={12} aria-hidden="true" />
        </Link>
        {data.tier === "admin" && (
          <Link
            href="/admin"
            className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-foreground hover:bg-muted"
          >
            Admin
            <ChevronRight size={12} aria-hidden="true" />
          </Link>
        )}
      </div>
    </SectionCard>
  )
}

function AppInfoCard({
  data,
}: {
  data: Extract<AccountViewData, { kind: "staff" }>
}) {
  // Voice-dictation support detection. Runs client-side because the
  // SpeechRecognition APIs only exist on window; we render a neutral
  // "Checking…" row on first paint and swap to yes/no once mounted.
  const [voiceSupport, setVoiceSupport] = useState<
    "checking" | "supported" | "unsupported"
  >("checking")
  useEffect(() => {
    if (typeof window === "undefined") return
    const anyWindow = window as unknown as {
      SpeechRecognition?: unknown
      webkitSpeechRecognition?: unknown
    }
    const supported =
      typeof anyWindow.SpeechRecognition !== "undefined" ||
      typeof anyWindow.webkitSpeechRecognition !== "undefined"
    setVoiceSupport(supported ? "supported" : "unsupported")
  }, [])

  return (
    <SectionCard title="App info" icon={<Info size={12} aria-hidden="true" />}>
      <ul className="flex flex-col divide-y divide-border">
        <li className="flex items-center justify-between gap-3 py-2 text-xs">
          <span className="flex items-center gap-2 text-muted-foreground">
            <Sparkles size={13} aria-hidden="true" />
            Build
          </span>
          <span className="font-mono text-[11px] text-foreground">
            {data.commitSha ?? "local"}
          </span>
        </li>
        <li className="flex items-center justify-between gap-3 py-2 text-xs">
          <span className="flex items-center gap-2 text-muted-foreground">
            <Mic size={13} aria-hidden="true" />
            Voice dictation
          </span>
          <VoiceSupportBadge state={voiceSupport} />
        </li>
        <li className="flex items-center justify-between gap-3 py-2 text-xs">
          <span className="flex items-center gap-2 text-muted-foreground">
            <ShieldCheck size={13} aria-hidden="true" />
            Field theme
          </span>
          <span className="text-[11px] text-foreground">
            Automatic on /tech
          </span>
        </li>
      </ul>
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        Voice dictation is used by Ask-a-Tech and the quick notes panel.
        It depends on the browser&apos;s Web Speech API — Safari on iOS
        and Chrome on Android are supported; some in-app browsers are
        not.
      </p>
    </SectionCard>
  )
}

function VoiceSupportBadge({
  state,
}: {
  state: "checking" | "supported" | "unsupported"
}) {
  if (state === "checking") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
        <Loader2 size={11} className="animate-spin" aria-hidden="true" />
        Checking…
      </span>
    )
  }
  if (state === "supported") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-secondary-foreground">
        <CheckCircle2 size={11} aria-hidden="true" />
        Supported
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
      <XCircle size={11} aria-hidden="true" />
      Unsupported
    </span>
  )
}

function MembershipCard({
  data,
}: {
  data: Extract<AccountViewData, { kind: "consumer" }>
}) {
  // Resolve "VIP member" / "Free account" via the shared `formatTierLabel`
  // + `isPaidTier` helpers. That collapses the legacy `vip` DB value into
  // the same UI copy as `paid`, so a customer whose row hasn't been
  // migrated yet sees the correct membership label and blurb.
  const paid = isPaidTier(data.tier)
  const tierCopy = paid
    ? {
        label: `${formatTierLabel(data.tier)} member`,
        blurb:
          "Thanks for supporting Elevate Home Advisor — you have full access to the concierge features, priority scheduling, and member-only pricing.",
      }
    : {
        label: `${formatTierLabel(data.tier)} account`,
        blurb:
          "You're on the free tier. Upgrading unlocks VIP concierge features, priority scheduling, and member pricing.",
      }

  return (
    <SectionCard
      title="Membership"
      icon={<Crown size={12} aria-hidden="true" />}
    >
      <div className="mb-3 flex items-center gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
            paid
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border bg-muted text-foreground"
          }`}
        >
          <Crown size={12} aria-hidden="true" />
          {tierCopy.label}
        </span>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {tierCopy.blurb}
      </p>
    </SectionCard>
  )
}

function SignOutCard() {
  const [pending, setPending] = useState(false)

  async function handleSignOut() {
    setPending(true)
    try {
      const supabase = createClient()
      await supabase.auth.signOut()
    } catch (err) {
      console.warn("[v0] account: supabase.signOut rejected, continuing:", err)
    }
    // Hard nav to tear down the React tree and re-read cookies on a
    // fresh request. Same pattern used by the admin sidebar sign-out.
    if (typeof window !== "undefined") {
      window.location.href = "/"
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <button
        type="button"
        onClick={handleSignOut}
        disabled={pending}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm font-semibold text-destructive transition hover:bg-destructive/15 disabled:opacity-60"
      >
        {pending ? (
          <>
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            Signing out…
          </>
        ) : (
          <>
            <LogOut size={14} aria-hidden="true" />
            Sign out
          </>
        )}
      </button>
    </section>
  )
}
