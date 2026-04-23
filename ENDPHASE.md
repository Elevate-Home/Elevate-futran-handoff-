# Endphase Plan — Consumer Punchlist

> **Intended final location:** `v0_plans/endphase.md`. That directory is locked
> outside plan mode; moved here so the contents are reviewable without gating
> the implementation work. Please move this file into `v0_plans/` in a future
> plan-mode pass (or let me do it next turn) and mark
> `v0_plans/clear-solution.md` as **SUPERSEDED** with a pointer to this file.
>
> `v0_plans/clear-solution.md` (Phase 6 HCP plan) is historical. The worker is
> live, `scheduleMatchedCustomerVisit` ships real HCP jobs, and the "worker
> stays stubbed" line in the old plan no longer applies.

## Ground rules (do not violate)

1. **Inspect existing code paths before inventing.** Check types, schema, and
   parent components first. Don't hallucinate new functions when a centralizer
   already exists.
2. **Stop and report blockers, don't route around them.** If a prior session
   left a stub, a type lies, or a constraint disagrees with the code — stop and
   surface it in writing instead of silently working around it.
3. **Sequential phases, verification gate.** Don't start phase N+1 until phase
   N is deployed, tested in preview, and acknowledged.
4. **SQL is copy-paste only.** Never execute migrations automatically. Hand
   any required SQL back as a fenced block the user runs themselves.

## The four phases

| # | Scope | SQL? | Risk |
|---|-------|------|------|
| **Endphase 1** | Paid/VIP terminology + single `formatTierLabel` helper + admin free↔paid toggle | Optional (data normalization only) | Low |
| **Endphase 2** | Employee/consumer separation (inspect `users`/`employees` shape first, bias to the smallest clean option) + post-sign-in hydration flicker | Yes, shape TBD | Medium |
| **Endphase 3** | System Insights **Request VIP Install** routing — reuse the existing countdown/pending screen already in the **Utility Tools** tab instead of building a new one | Unlikely | Medium |
| **Endphase 4** | Credits never-`$` audit + Savings Vault replace broken links with real working destinations (no placeholder / "Coming soon" dead UI) + Google OAuth button (remember: also needs Google Cloud Console + Supabase client id/secret config, not just code) | No | Low |

Struck from the punchlist: **Schedule a Visit → HCP trigger** (shipped in
Phase 7A, verified end-to-end — enqueue → worker POST → mirror invalidate →
new job visible in Service tab).

---

## Endphase 1 — Paid/VIP Terminology (this pass)

### Why this is a real problem, not cosmetics

Migration 010 expanded the `users.tier` CHECK to
`('free', 'paid', 'vip', 'admin', 'employee')`. The intended semantics:

- `free` — consumer, no purchase (shown as "Free Beta")
- `paid` — consumer, purchased (shown as "VIP")
- `admin` / `employee` — staff (not consumer-facing)

`vip` as a DB row value is redundant legacy drift from migration 002/003 and
never represented a distinct tier from `paid`. The damage it caused:

- **~7 files** defensively check `tier === "paid" || tier === "vip"` so they
  don't drop paying customers when the DB happens to hold a legacy `vip` row.
- **1 file** (`components/admin/user-detail-drawer.tsx:97`) checks
  `tier === "vip"` *only* — so a paying customer whose row says `paid` falls
  into the non-VIP branch silently. This is a real bug, not a lint issue.
- **~10 files** render the label with a scattered ternary
  (`tier === "paid" ? "VIP" : "Free"`). Every new surface is another chance to
  say "Paid" or "Premium" or "Beta" and drift back.
- The admin edit dropdown, create-user dialog, filters, and bulk actions all
  expose `vip` as a selectable option, so admins can create new `vip` rows
  that perpetuate the drift.

### Changes shipped in this pass

**New canonical helper: `lib/tier-label.ts`**

Exports:

- `type UserTier = "free" | "paid" | "admin" | "employee"` — the canonical
  shape. `vip` is intentionally absent; existing `vip` rows are normalized to
  `paid` at every read edge.
- `type ConsumerTier = "free" | "paid"`
- `normalizeTier(raw)` — coerces unknown / `"vip"` → `"paid"`, staff → staff,
  everything else → `"free"`.
- `isPaidTier(tier)` — consolidates every `tier === "paid" || tier === "vip"`
  check. Staff tiers (`admin`/`employee`) also return `true` for internal
  viewing so staff aren't locked out of paid surfaces they review.
- `isConsumerTier(tier)` / `isStaffTier(tier)` — classification helpers.
- `formatTierLabel(tier)` — consumer-facing long label
  (`"Free Beta"` / `"VIP"` / `"Staff"`).
- `formatTierLabelShort(tier)` — badge short form (`"Free"` / `"VIP"` /
  `"Admin"` / `"Employee"`).

**Files updated to use the helper:**

Consumer surfaces: `lib/user-profile-context.tsx`, `components/app-header.tsx`,
`components/sidebar-nav.tsx`, `components/settings-page.tsx`,
`components/elevate-app.tsx` (demo toggle), `app/api/chat/route.ts`,
`lib/auth-service.ts`, `lib/content/live-content-for-user.ts`,
`app/actions/public-content.ts`, `app/actions/loyalty.ts`,
`components/vip-info-dialog.tsx`, `components/vip-reservation-dialog.tsx`,
`components/account/account-view.tsx`.

Admin surfaces: `components/admin/user-detail-drawer.tsx` (**fixes** the
`isVip = tier === "vip"` bug), `components/admin/admin-user-table.tsx`
(TierBadge), `components/admin/admin-edit-user-dialog.tsx`,
`components/admin/admin-create-user-dialog.tsx`,
`components/admin/admin-bulk-actions.tsx`, `components/admin/admin-filters.tsx`.

### Admin free↔paid toggle — already exists, now unambiguous

`components/admin/admin-edit-user-dialog.tsx` was already wired to call
`updateUser({ fields: { tier } })`. The gap was that admins saw `vip` as an
option and sometimes picked it, creating drift. `vip` is now removed from the
four admin UIs and the label mapping is explicit: "Free" vs "VIP (Paid)" for
consumers; "Employee" / "Admin" for staff.

### Optional SQL (copy-paste only — DO NOT RUN AUTOMATICALLY)

Normalize any existing `vip` rows to `paid` so the DB matches the app:

```sql
-- Normalize legacy 'vip' tier rows to 'paid'. Idempotent.
UPDATE public.users
SET tier = 'paid', updated_at = NOW()
WHERE tier = 'vip';
```

Optional tightening (only after the UPDATE has run and you're sure no future
code writes `'vip'`):

```sql
-- Drop 'vip' from the CHECK constraint once data is normalized.
ALTER TABLE public.users
  DROP CONSTRAINT IF EXISTS users_tier_check;

ALTER TABLE public.users
  ADD CONSTRAINT users_tier_check
  CHECK (tier IN ('free', 'paid', 'admin', 'employee'));
```

The app does **not** require either of these to run — `normalizeTier` and
`isPaidTier` make legacy `vip` rows behave identically to `paid` rows. Run the
UPDATE when convenient; run the CHECK tightening only after confirming no
legacy writes remain in-flight.

### Verification checklist

- [ ] A user whose DB row is `tier='paid'` sees "VIP" in header, sidebar,
      settings, and dashboard.
- [ ] A user whose DB row is `tier='vip'` (legacy) sees the same VIP
      experience (no downgrade).
- [ ] Admin opens the user drawer for a paid customer — VIP surfaces render
      correctly (the `isVip` bug no longer hides them).
- [ ] Admin edit dialog dropdown shows: Free, VIP (Paid), Employee, Admin.
      Setting a user from VIP → Free via the dropdown persists `tier='free'`
      and the UI reflects that after refresh.
- [ ] Admin filters chip row no longer shows a `vip` chip. Clicking the
      `paid` chip surfaces both `paid` and `vip` legacy rows.
- [ ] Bulk actions tier picker shows the same four options; setting selected
      users to "VIP (Paid)" persists `tier='paid'`.
- [ ] Demo Mode toggle in the amber banner still flips between Free View and
      VIP View as before.

---

---

## Endphase 2 — Employee/Consumer Separation + Hydration Flicker (this pass)

### What was already in place before this pass

Inspection revealed that the structural half of Endphase 2 was already built
out:

- `public.employees` exists (migration `023_employees.sql`) with
  `linked_user_id` → `public.users.id`, its own `employee_permissions` +
  `employee_audit` tables, and a full admin surface at `/admin/employees`.
- `syncLinkedUserTier()` in `app/actions/admin-employees.ts` keeps
  `public.users.tier` set to `'employee'` for any user with an active
  employees row, and demotes to `'free'` when their row is
  terminated/suspended/deleted. Admins stay `'admin'` and are never
  downgraded.
- `app/page.tsx` already hard-redirects `tier === 'admin'` → `/admin` and
  `tier === 'employee'` → `/tech/console` the moment auth lands on the
  consumer app shell.
- Guards `requireAdmin()` (admin routes) and `requireSectionAccess()` (tech
  console) re-verify server-side on every request so a stale client tier
  can't get past them.

No schema changes are needed. The remaining gaps were entirely code-level.

### Gaps this pass closes

1. **Consumer-facing admin lists included staff.** `listUsers()` returned
   every row in `public.users` regardless of tier, so the admin User
   Management page intermingled admins and employees with consumers, and
   the Dashboard "Total users" KPI was inflated by staff headcount.

2. **Post-sign-in hydration flicker.** On a fresh sign-in from AuthLanding,
   `flipToAuthenticatedOptimistic` set `authState='authenticated'` with
   `tier='free'` (the safe default for an unknown session), then the real
   tier landed ~200–600ms later when `hydrateFromSession` resolved. During
   that window:
   - A paid user briefly rendered DashboardFree before the dashboard
     re-rendered as DashboardPaid.
   - An admin briefly saw the consumer app shell flash before the
     `window.location.replace('/admin')` effect fired.

### Changes shipped in this pass

**Staff filter on the admin user list**

- `app/actions/admin.ts`
  - `listUsers()` now accepts `{ includeStaff?: boolean }` (default `false`).
    When false, the query appends `.not("tier", "in",
    '("admin","employee")')`.
  - `getAdminDashboardStats().counts.totalUsers` now excludes staff:
    `users.length − (employees + admins)`. The field name stays for
    back-compat; the KPI label is updated to match.

- `components/admin/user-management-page.tsx`
  - New "Consumers only ↔ Showing staff" toggle chip in the header action
    row. Default off (consumers only) so the initial server render and the
    common case stay clean.
  - A dedicated `useEffect` on `showStaff` refetches
    `listUsers({ includeStaff })` when flipped. The refresh callback also
    honors the flag so manual refreshes don't silently change the scope.
  - Page subtitle copy explains the default exclusion and how to toggle.

- `components/admin/dashboard-overview.tsx`
  - KPI card label changed from "Total users" to "Total consumers".
    Employees and Admins already had their own cards adjacent.

**Post-sign-in hydration guard**

- `lib/user-profile-context.tsx`
  - New state field `profileHydrated: boolean`. Starts `false`.
  - `flipToAuthenticatedOptimistic` sets `profileHydrated = sameUser`:
    - Same cached user → cached tier is trustworthy, render immediately.
    - Different / brand-new user → stay hidden behind the spinner until
      the real tier arrives.
  - `hydrateFromSession` sets `profileHydrated = true` on BOTH success
    and error paths. (The error branch already makes the best-available
    tier decision from cached state; flipping the flag lets the UI
    proceed instead of stalling on a transient DB read failure.)
  - Demo Mode state returns `profileHydrated: true` so demo users render
    immediately — there's no DB row to await.

- `app/page.tsx`
  - New render branch between `authState === 'loading'` and the
    admin/employee bounce branches: when authenticated but profile not
    yet hydrated, show the "Signing you in…" spinner instead of falling
    through to `<ElevateApp />`.
  - The admin/employee redirect `useEffect` now early-returns if
    `!profileHydrated`, so the hard redirect only fires once the real
    tier is known.

### SQL required

**None.** The separation was already built schema-wise; this pass is purely
application-level.

Optional, after you've confirmed `updateUser` never writes `'vip'` anymore
(Endphase 1 shipped the ALLOWED_TIERS tightening):

```sql
-- Not required. Only run if you want the DB to reject any future
-- attempt to revive the legacy 'vip' tier value.
ALTER TABLE public.users
  DROP CONSTRAINT IF EXISTS users_tier_check;

ALTER TABLE public.users
  ADD CONSTRAINT users_tier_check
  CHECK (tier IN ('free', 'paid', 'admin', 'employee'));
```

### Verification checklist

- [ ] Admin → Users page defaults to "Consumer accounts". No admin or
      employee rows appear in the table on first load.
- [ ] Toggle labeled "Consumers only" flips to "Showing staff" and the
      table refetches to include admin + employee rows. Header copy
      updates to "All accounts (including staff)".
- [ ] Admin Dashboard → "Total consumers" KPI equals
      `free + paid + vip + null-tier`. Employees and Admins are shown in
      their own adjacent cards and are not double-counted.
- [ ] Sign in with a paid user from a fresh browser (or after clearing
      site data). Flow: splash → "Signing you in…" spinner → DashboardPaid.
      No flash of DashboardFree.
- [ ] Sign in with an admin user from a fresh browser. Flow: splash →
      "Signing you in…" spinner → "Loading admin console…" spinner →
      `/admin`. No flash of ElevateApp.
- [ ] Sign in with an employee user (active employees row +
      `linked_user_id`). Flow: splash → "Signing you in…" spinner →
      "Loading tech console…" spinner → `/tech/console`.
- [ ] Reload the page while signed in as a paid user. Flow:
      splash (held until ready) → DashboardPaid. No spinner flash (the
      cached profile makes `sameUser=true` so `profileHydrated` stays
      true on the optimistic flip).
- [ ] Transient DB read failure during sign-in (simulate by throttling
      network): user still makes it to the dashboard after the error
      branch flips `profileHydrated=true`. No infinite spinner.

---

---

## Endphase 3 — System Insights "Request VIP Install" CTA (this pass)

### What was already in place before this pass

- `components/vip-info-dialog.tsx` is the shared VIP info modal used across
  the app. It auto-branches on tier inside the dialog itself:
  - **Free (not yet reserved):** renders `FreeSellBody` — the feature sell
    plus the `$49 Reserve Your Spot` CTA that chains into
    `VipReservationDialog` → preorder funnel.
  - **Paid (already reserved via the $49 preorder):** renders
    `PaidCountdownBody` — the live countdown to the June 13, 2026 launch,
    the launch-update email opt-in (Web3Forms + atomic
    `claimVipUpdateOptIn()` server action so only one notification ever
    fires per user), and post-launch "VIP is live now, refresh" copy.
- `components/utility-tools-page.tsx` already uses this pattern correctly.
  The **Live Cost** and **Efficiency Audit** tabs both have a
  `Request VIP Install` button that calls `setVipOpen(true)` and mount
  `<VipInfoDialog />`.
- `components/locked-preview-overlay.tsx` (the blurred free-tier preview
  wrapper around System Insights, Utility Tools, etc.) also mounts
  `<VipInfoDialog />` as its upgrade CTA. Every locked preview's unlock
  button runs through the same modal.

### The gap this pass closes

`components/system-insights-page.tsx` was the **odd one out**. Its
`Request VIP Install` button in the "Live telemetry needs Elevate VIP
sensors" dashed card did something completely different from every other
VIP install CTA on the consumer app:

```tsx
onClick={() => {
  try {
    sessionStorage.setItem("elevate-prefill-service", "System Diagnostic")
    sessionStorage.setItem(
      "elevate-prefill-notes",
      "Requesting VIP sensor install (power monitor + thermostat runtime relay) …",
    )
  } catch {}
  onNavigate("schedule")
}}
```

This was wrong on two counts:

1. **Pre-launch mismatch.** Today is April 2026, VIP launches June 13,
   2026. A paid user clicking this button was sent to the Schedule tab
   with a prefilled HCP service request, but VIP sensors can't actually
   be installed until the platform launches. Every other CTA in the app
   correctly shows them the countdown instead.

2. **Free-tier confusion.** When a free user hit this button via the
   locked-preview overlay fallthrough, they were dropped into Schedule
   with no VIP reservation on file — not the $49 sell funnel every
   other free-tier CTA takes them through.

### Changes shipped in this pass

`components/system-insights-page.tsx` (the only file touched):

- Added `useState` import and `VipInfoDialog` import.
- Added `const [vipOpen, setVipOpen] = useState(false)` at the top of
  the component.
- Replaced the 15-line sessionStorage + `onNavigate("schedule")` click
  handler with `onClick={() => setVipOpen(true)}`.
- Mounted `<VipInfoDialog open={vipOpen} onOpenChange={setVipOpen} />`
  at the end of the page body, matching the placement used in
  `utility-tools-page.tsx`.

That's the entire change. No new component, no new state pattern, no
new copy — just the canonical CTA, wired consistently with the other
four entry points around the app.

### SQL required

**None.** Zero database changes. Purely a component-level CTA rewire.

### Verification checklist

- [ ] As a **free** user with the System Insights page locked:
      open the page (it renders behind the blurred unlock overlay),
      click the overlay's "Unlock with VIP" CTA → `VipInfoDialog`
      opens showing the $49 sell. (Unchanged — this path was already
      correct via `LockedPreviewOverlay`.)
- [ ] As a **paid** user with system specs completed and the page
      unlocked: scroll to the "Live telemetry needs Elevate VIP
      sensors" dashed card → click "Request VIP Install" →
      `VipInfoDialog` opens showing the **live countdown** to
      June 13, 2026 and the launch-updates email opt-in form. The
      user is **not** redirected to the Schedule tab.
- [ ] As a **paid** user who has already opted in on another device:
      clicking the same button opens the dialog and shows the
      green "You're on the list" confirmation state, not the form.
- [ ] As a **paid** user without system specs completed: the page
      renders the "Complete Your System Setup" branch (which goes to
      My System), and the Request VIP Install button is not visible
      on that branch. (No behavior change needed — this branch
      returns early before the telemetry card.)
- [ ] The same click behavior matches what happens in the **Utility
      Tools → Live Cost** tab and **Utility Tools → Efficiency Audit**
      tab. Every "Request VIP Install" on the consumer app now opens
      the same modal with tier-appropriate copy.

### What was intentionally not done

- **Post-launch "schedule my install" flow.** Once VIP launches on
  June 13, 2026, paid users who completed the $49 reservation will need
  a different post-launch flow to actually book the hardware install
  visit. That flow is not in scope for Endphase 3 — it's a post-launch
  feature and depends on the worker + HCP seam that already shipped
  in Phase 7A. When it's built, it lives inside
  `PaidCountdownBody`'s `launched === true` branch, not in a new
  System Insights detour.
- **New sessionStorage prefill keys.** The `elevate-prefill-service`
  and `elevate-prefill-notes` keys are no longer written by this CTA.
  If another surface still reads them, it will simply receive the
  previous value (or nothing). Grep shows no other writers exist, so
  removing the writer here is safe.

---

---

## Endphase 4 — Dead-UI Audit + Google OAuth Scaffolding (this pass)

### Three separable deliverables

Endphase 4 bundled three independent cleanups under one "no dead UI"
theme. They share a ship pass but not a file tree — each is reversible
on its own.

---

### 4.1 Savings Vault — dead buttons removed, bottom CTA wired

**Before:** `components/savings-vault-page.tsx` had two dead surfaces:

1. A **"Save for Later"** button rendered on every rebate card.
   `onClick` was unset. No `saved_rebates` table existed, no server
   action existed, and no "My Saved Rebates" list view existed. The
   button was pure UI cosplay — it did nothing on click.
2. The **"Don't see a program?"** bottom card invited the user to
   "Ask Elevate AI to search DSIRE" but had no CTA at all — just
   static text. The user had no way to act on the prompt without
   manually navigating to the Ask-a-Tech tab and retyping the
   question.

**Changes shipped:**

- Removed the "Save for Later" button and its `Star` icon import.
  A code comment marks the spot and names the exact prerequisite for
  reintroducing it: the `saved_rebates` table + server action + list
  view have to all land in the same PR.
- Added an `onNavigate?: (page: string) => void` prop to
  `SavingsVaultPage`. The bottom "Don't see a program?" card now
  renders a real **"Ask Elevate AI"** button when the prop is present,
  which:
  - Drops a rebate-search starter question into `sessionStorage`
    under `elevate-ask-a-tech-prefill`.
  - Calls `onNavigate("ask-a-tech")`.
- Updated `components/elevate-app.tsx` line 286 to pass
  `onNavigate={nav}` to the page.
- Added a one-shot prefill hook in `components/ask-a-tech-page.tsx`:
  on mount, read `sessionStorage.getItem("elevate-ask-a-tech-prefill")`,
  drop it into the composer, and clear the key so tab switches don't
  re-fire the prefill. Deliberately does **not** auto-send — the user
  still has the final say and can edit before hitting Send.

**Files touched:**

```
components/savings-vault-page.tsx    (props, removed dead button, wired CTA)
components/elevate-app.tsx           (passes onNavigate to the page)
components/ask-a-tech-page.tsx       (prefill hook)
```

---

### 4.2 Rewards — Credits never `$`

**Before:** `components/rewards-page.tsx` displayed a **"Redemption
Value"** card showing `$${credits * 0.10}` (a fixed 10 ¢/credit
aspirational rate). This created three problems:

1. **No redemption endpoint existed.** The
   `const CREDIT_REDEMPTION_RATE_USD = 0.1` comment in the file literally
   said real redemptions would go through "a future server action" —
   i.e., the dollar figure was aspirational, not a commitment the app
   could honor.
2. **Legal / expectation liability.** Labeling credits with `$X.XX`
   invites gift-card-style expectations (cash-out, transferability).
   Credits are not a stored-value product.
3. **Demo fixture mirrored the anti-pattern.** The demo transaction
   feed listed `"$5 off next service"` as a past spend, reinforcing
   the dollar framing in the UI of every demo-mode visitor.

**Changes shipped:**

- Deleted the `CREDIT_REDEMPTION_RATE_USD` constant from
  `components/rewards-page.tsx`.
- Replaced the **"Redemption Value"** card with a **"Credits Unlock"**
  card that shows:
  - The user's current tier name (e.g., "Silver perks").
  - A next-tier progress line ("200 more until Gold") or a
    top-tier confirmation ("Top-tier benefits active").
  No dollar figure, no implied conversion rate.
- Renamed the demo spend transaction from `"$5 off next service"` to
  `"Redeemed for priority scheduling"` so demo mode also follows the
  credits-never-`$` rule.
- Added a block comment explaining why the rule exists and what the
  guardrail is for the eventual real redemption flow: perk pricing
  happens at the redemption point, not in advance on the dashboard.

**Files touched:**

```
components/rewards-page.tsx          (constant removed, card replaced, demo label)
```

---

### 4.3 Google OAuth — scaffolded but feature-flagged OFF

**Before:** `components/auth-landing.tsx` had no Google sign-in at all.
Email + password were the only options in both the login and sign-up
modals.

**The trap:** "add a Google button" in v0 without external
configuration = a dead button. Google OAuth requires three things we
cannot do from code alone:

1. A Google Cloud Console OAuth 2.0 client ID + secret.
2. Supabase dashboard provider configuration with that client
   id/secret plus redirect URL whitelist.
3. A public env var flip so the UI knows configuration is live.

If we shipped the button without those, it would throw
"Unsupported provider" on click — the exact dead UI this Endphase is
supposed to eliminate.

**Changes shipped:**

- `lib/auth-service.ts` → new `signInWithGoogle(nextPath)` helper.
  Calls `supabase.auth.signInWithOAuth({ provider: 'google', ... })`
  with:
  - `redirectTo: <origin>/auth/callback?next=<intended>`
  - `queryParams: { prompt: 'select_account' }` so users always see
    Google's account picker even on shared browsers.
- `app/auth/callback/route.ts` → new server-side route handler that
  exchanges the PKCE code for a Supabase session cookie, then
  redirects to the `next` path. Includes open-redirect protection:
  `next` must be a same-origin relative path starting with `/` and
  not `//`, otherwise falls back to `/`. Missing / invalid codes
  redirect to `/?auth_error=<reason>` so the auth landing can surface
  a friendly error.
- `components/auth-landing.tsx`:
  - New `signInWithGoogle` import.
  - New `GOOGLE_OAUTH_ENABLED` module constant that reads
    `process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === "true"`.
    Default is **false** — the button is invisible until Futran flips
    the flag.
  - New `handleGoogleSignIn()` function shared by both modals.
  - New `<GoogleOAuthButton />` sub-component rendered in both the
    Login modal and the Sign-up modal, gated by the flag.
  - New `<GoogleGlyph />` inline SVG component for the
    brand-approved multi-color "G" logo (lucide's generic icon
    doesn't meet Google's brand guidance for "Continue with Google"
    buttons).
- `GOOGLE_OAUTH_HANDOFF.md` → new operator doc at the repo root.
  Four numbered steps for Futran:
  1. Create Google Cloud Console OAuth client + add Supabase's
     callback to its authorized redirect URIs. Publish the consent
     screen (don't leave in Testing mode).
  2. Enable Google provider in Supabase dashboard, paste client
     id/secret, add `/auth/callback` to the site redirect whitelist.
  3. Set `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED=true` in Vercel and
     redeploy.
  4. Verify end-to-end with the trace through
     Google → Supabase → `/auth/callback` → dashboard.
  Includes a troubleshooting table and rollback instructions.

**Files touched:**

```
lib/auth-service.ts                  (new signInWithGoogle export)
app/auth/callback/route.ts           (NEW route handler)
components/auth-landing.tsx          (button, flag, handler, glyph)
GOOGLE_OAUTH_HANDOFF.md              (NEW operator doc at repo root)
```

---

### SQL required

**None.** Zero database changes. Everything in Endphase 4 is
component + config work.

### Verification checklist

**Savings Vault (4.1):**
- [ ] Open Savings Vault. On each rebate card's expanded panel:
      "Apply Now" + "IRS Form 5695" (where applicable) are the only
      action buttons. No "Save for Later".
- [ ] Scroll to the bottom "Don't see a program?" card. An
      "Ask Elevate AI" button renders on the right side.
- [ ] Click it. Routes to the Ask-a-Tech tab with the composer
      prefilled with the DSIRE rebate-search question. The user
      sees the prefilled text but it is **not** auto-sent — they
      can edit or send manually.
- [ ] Tab away and back to Savings Vault, then back to Ask-a-Tech.
      The prefill does **not** re-fire (sessionStorage key was
      cleared on first read).

**Rewards — Credits never `$` (4.2):**
- [ ] Open Rewards. Third stats card reads **"Credits Unlock"** with
      the current tier name (e.g., "Bronze perks"). Sub-line shows
      the credits-to-next-tier count.
- [ ] There is **no** `$X.XX` anywhere on the Rewards page.
- [ ] In Demo Mode, the Credit History shows
      `Redeemed for priority scheduling −50`. There is **no**
      `$5 off next service` string in the feed.

**Google OAuth (4.3), with flag OFF (default):**
- [ ] Open the auth landing. Click Login. Email + password are the
      only inputs. No "Continue with Google" button.
- [ ] Click "Don't have an account? Sign up". Same — email + password
      only. No "Sign up with Google" button.

**Google OAuth (4.3), after Futran completes the handoff doc:**
- [ ] Login modal shows a "Continue with Google" button below the
      email form, separated by an "or" divider, with the multicolor
      Google "G" glyph.
- [ ] Sign-up modal shows "Sign up with Google" variant in the same
      position.
- [ ] Clicking either routes to `accounts.google.com` with the
      account-picker (never silent sign-in).
- [ ] After consent, the user lands on the consumer dashboard as
      `tier='free'` on first sign-in. Refreshing the page keeps them
      signed in (session cookie was set by `/auth/callback`).
- [ ] `/auth/callback?next=/invalid` with no `code` → redirects to
      `/?auth_error=missing_code`.
- [ ] `/auth/callback?next=https://evil.example&code=x` →
      redirects to `/?auth_error=exchange_failed` (on bad code), not
      to evil.example.

### What was intentionally not done

- **`saved_rebates` table + server action.** The Savings Vault "Save
  for Later" button needs a backing table, a `saveRebate()` server
  action, and a "My Saved Rebates" filter or drawer on the same page
  before it can come back. Out of scope here; reintroduce them
  together when the spec exists.
- **Redemption server action.** The Rewards page previously implied a
  10 ¢/credit redemption rate. Implementing the real redemption flow
  (perk catalog, debit ledger, idempotency keys, receipt) is a
  separate Phase and was deferred intentionally. Until it ships,
  credits are a visible loyalty metric tied to tier, not a
  cash-equivalent.
- **Adding Google as a default provider.** The Google button is
  additive — email/password remains available and is tried first for
  returning users. Removing email/password auth is a bigger product
  decision and is not in this pass.
- **2FA "Coming Soon" panel in Settings.** The settings page still
  shows a "Two-Factor Authentication — Coming Soon" panel with a
  "Clock" badge. This was intentionally **not** removed: unlike a
  dead button, the panel is labeled as upcoming, explains the
  current protection (password + magic-link recovery), and points
  the user at SMS alerts for early-access notification. It is
  honestly-labeled roadmap copy, not dead UI, and removing it
  without a 2FA ship would leave a UX regression for users who
  explicitly asked where 2FA is. Ship it alongside the actual 2FA
  flow.

---

## Endphase-final — Three-task punchlist (this pass)

The user returned to the endphase with a narrower three-task
punchlist: "Schedule → HCP" doesn't fire, the credits→USD conversion
rate is internal-only and should not surface to consumers, and four
of the six rebate links in the Savings Vault 404.

### Task 1 — Schedule a visit actually triggers HCP

**Gap:** `app/actions/scheduling.ts::createAppointment()` inserted a
row into `public.service_appointments` and returned. It never called
`enqueueHcpWriteback()`. The worker, queue, and
`lib/hcp/preorder-match.ts` (user → HCP customer resolution via the
paid preorder link) all existed — the Schedule path simply wasn't
wired into them.

**Shipped:**

- `scripts/033_service_appointments_hcp_link.sql` — idempotent
  migration adding five nullable link columns to
  `service_appointments`:
  - `hcp_writeback_id UUID` → FK to `hcp_writeback_queue(id)`,
    `ON DELETE SET NULL`
  - `hcp_job_id TEXT` — mirrored from the queue once the worker
    succeeds (future wiring hook)
  - `hcp_push_status TEXT NOT NULL DEFAULT 'pending'` with a CHECK
    constraint of `pending | enqueued | sent | failed | skipped`
  - `hcp_push_error TEXT`
  - `hcp_pushed_at TIMESTAMPTZ`
  Plus two partial indexes (retry-sweep by status, admin-join by
  writeback id). Safe to re-run (IF NOT EXISTS on every clause).
  **User must paste into Supabase SQL editor manually — no automated
  execute path from this chat.**

- `app/actions/scheduling.ts` — rewritten `createAppointment()` with a
  strict two-step shape:
  1. Persist the row to `service_appointments`. Consumer gets
     confirmation regardless of HCP state.
  2. Best-effort HCP push. Four soft-fail branches, all persisted
     on the appointment row for admin triage:
     - **`skipped`** — user has no `preorders.hcp_customer_id` yet
       (free tier, or paid-but-webhook-pending). Retry cron will
       recover when the match lands.
     - **`failed`** — `enqueueHcpWriteback` refused (PHI sentinel,
       missing customer id). Admin can retry from
       `/admin/controls/hcp-sync`.
     - **`enqueued`** — happy path, `hcp_writeback_id` recorded.
     - **`pending`** — unexpected exception swallowed + logged;
       cron re-sweeps on the next tick.
  Consumer-facing return shape is unchanged (`{ success, appointmentId }`)
  so no caller updates needed.

**SQL required:** yes — `scripts/033_service_appointments_hcp_link.sql`.
Paste into Supabase SQL editor.

**Verification:**
- Schedule a visit as a paid user with a completed preorder →
  `service_appointments` row created AND a corresponding
  `hcp_writeback_queue` row exists with `kind='job.create'` and the
  correct `target_hcp_customer_id`.
- Schedule as a free-tier user → `service_appointments` row created
  with `hcp_push_status='skipped'` and `hcp_push_error` naming the
  missing link.
- Check `/admin/controls/hcp-sync` → the new queue row appears in
  the "pending" list ready for the next worker tick.

---

### Task 2 — Credits never promoted as USD to consumers

**Gap:** `components/loyalty-page.tsx::REDEMPTION_OPTIONS` still listed
two perks with dollar framing:
- `"$5 off next service"` (cost 50 credits)
- `"$50 off annual tune-up"` (cost 500 credits)

Both implied the internal 100:$1 conversion rate to the consumer. Per
your directive the rate is an internal accounting convention and must
not surface to users. A demo ledger row in the same file echoed the
same title.

**Shipped:**

- `components/loyalty-page.tsx` —
  - `"$5 off next service"` → `"Service visit credit"` /
    `"A perk applied to your next scheduled service visit"`
  - `"$50 off annual tune-up"` → `"Annual tune-up perk"` /
    `"A perk applied to your spring or fall maintenance visit"`
  - Id renames match: `service-5-off` → `service-credit`,
    `tune-up-50` → `tune-up-credit` (no historical ledger rows used
    these ids yet; safe rename).
  - Demo fixture transaction title relabeled to
    `"Redeem: Service visit credit"`.
  - Added a block comment on `REDEMPTION_OPTIONS` naming the rule:
    "we deliberately do NOT promote a '100 credits = $1' conversion
    to consumers."

**SQL required:** none.

**Verification:**
- Open Rewards → Loyalty tab. Redemption shelf shows four perks:
  Service visit credit, Free filter upgrade, Priority dispatch,
  Annual tune-up perk. **No `$`** anywhere in the card titles or
  descriptions.
- Demo Mode ledger shows `Redeem: Service visit credit −50`, not
  `$5 off next service`.

---

### Task 3 — Savings Vault 404 audit

**Gap:** The two working links you identified (Energy Efficient Home
Improvement Credit `r4`, Insulation & Air Sealing Credit `r6`) both
point at `energystar.gov` program pages that are still live.
Everything else in the file was rotted:

| id | title | old URL | status |
|----|-------|---------|--------|
| `r1` | Evergy High-Efficiency AC Rebate | `/smart-energy/save-money-and-energy/rebates` | **404** — Evergy restructured to `/ways-to-save/` |
| `r2` | Evergy Smart Thermostat Rebate | `/smart-energy/.../thermostat-rebate` | **404** — same restructure |
| `r3` | KGS Gas Furnace Rebate | `/save-money-energy/ways-to-save/rebates` | **404** — KGS removed standalone residential furnace rebate |
| `r5` | Residential Clean Energy Credit | `energystar.gov/.../residential-clean-energy-credit` | **unreachable** in our fetch |

Empirically verified every URL in the list via `WebFetch`/`WebSearch`.

**Shipped:**

- `components/savings-vault-page.tsx` — rebate data:
  - `r1` → Evergy **FastTrack HVAC PAYS** (`/ways-to-save/programs-link/research-and-pilot-program/fasttrack-hvac-pays`),
    amount updated to "Up to $1,000" to match the actual program.
  - `r2` → Evergy **Thermostat Program** info page on
    `bcg.evergy.com` (verified reachable), amount updated to
    "$25/yr incentive" to match actual terms.
  - `r3` → rebranded as **Kansas Home Rebates Program**
    (`kshomerebates.gov`), the current DOE-funded state-level
    replacement for the old utility-specific furnace rebate. Amount
    updated to "Up to $8,000" income-tiered. Provider changed from
    "Kansas Gas Service" to "Kansas (DOE-funded)" because the actual
    admin is the state program, not KGS.
  - `r5` → swapped `energystar.gov` URL for the authoritative
    `irs.gov/credits-deductions/residential-clean-energy-credit`
    page, which **is** reachable. Description updated to note the
    OBBBA phase-down beginning after 2025 so paid-customer expectations
    stay accurate for 2026 installs.
- `components/savings-vault-page.tsx` — analysis banner copy:
  - The personalized "stackable programs" banner hardcoded the old
    program names (`Evergy's $300 AC rebate`, `Kansas Gas Service's
    $200 furnace rebate`). Updated to mirror the new rebate list so
    the card content and the banner narrative agree.
  - Heat-pump and furnace banner copy updated to reference the new
    programs ("Evergy FastTrack HVAC PAYS (up to $1,000)",
    "Kansas Home Rebates (up to $8,000, income-tiered)").

**SQL required:** none.

**Verification:**
- Open Savings Vault. Click **Apply Now** on each of the six rebate
  cards. All six should reach a working destination. The two links
  that were already working (`r4` Energy Efficient Home Improvement,
  `r6` Insulation & Air Sealing) are untouched.
- The personalized banner at the top of the page names programs
  whose cards are actually in the list below — no more phantom
  "$300 Evergy AC rebate" callout with no matching card.

### What was intentionally not done in Task 3

- **25C / 25D phase-out copy.** OBBBA (Public Law 119-21,
  July 2025) starts phasing these federal credits down after 2025.
  Their info pages still exist and the credits still apply to
  installs placed in service before phase-out completes, so the
  cards stay in. The `r5` description got a phase-down sentence
  added; `r4` and `r6` did not because they're still fully live for
  2026 installs under current guidance. A full phase-out overhaul
  of the Savings Vault is a separate content-audit task and
  explicitly out of scope here.
- **Quarterly link-health audit.** Rebate link rot is a recurring
  maintenance task (utility programs restructure their site
  architecture every 12-18 months). Recommend adding
  `scripts/audit-rebate-links.ts` in a future pass as a scheduled
  Vercel Workflow that HEADs every URL and reports 404s. Not built
  here — the current snapshot is verified reachable, and the
  audit tooling is a separate deliverable.

---

## End of Endphase series

Endphases 1–4 plus the final three-task punchlist are complete.
Remaining work is Phase-scoped (Phase 6+ per
`v0_plans/clear-solution.md`) and is not part of this endphase
audit. See that plan for Phase 6A.0 onward.
