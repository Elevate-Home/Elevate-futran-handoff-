# Elevate Watchdog Beta - Architecture Complete

## What Was Built

### 1. Two-Engine Architecture ✓
- **happy-number.ts**: Human Engine - calculates comfort fingerprint (0-100) based on lifestyle inputs
- **hvac-math.ts**: Mechanical Engine - calculates what HVAC equipment must do to hit that target
- These are philosophically separate and never conflated

### 2. Lead Capture Flow (No Stripe) ✓
- "Reserve Your Spot - $49" button opens a Radix modal (not payment page)
- Collects: Name, Email, Phone, Address, ZIP
- Submits to Web3Forms (sends notification to Elevate team)
- User sees success state: "Hardware Reserved. We'll text you a secure $49 invoice shortly."

### 3. Supabase Integration ✓
- Three tables created (via SQL migration script):
  - `users` - tier (free/paid), contact info
  - `comfort_profiles` - Human Engine data
  - `system_specs` - Mechanical Engine data
- RLS policies allow read/write (admin writes go through server actions gated by Supabase Auth + the `lib/admin-guard.ts` role model at `/admin`)
- Database operations layer: `lib/database.ts`

### 4. User Profile Context ✓
- Stores tier, comfort profile, system specs, calculated Happy Number
- Syncs across all pages
- Persists to localStorage
- Supports Supabase integration ready

### 5. Housecall Pro Integration (Manual) ✓
- No direct API connection needed
- Workflow: Web3Forms → Email → HCP manual entry → Pay by Text
- You create customer profile, send invoice (90 seconds)
- Customer pays, you toggle tier in admin dashboard

### 6. Admin Console ✓
- Route: `/admin` (legacy `/internal` surface has been removed)
- Authentication: Supabase Auth session + `admin_users` RBAC row
- Per-section access is enforced server-side by `lib/admin-guard.ts`
  (`requireAdmin`, `requireSectionAccess`) — every admin server action
  re-checks the caller's role and section grants
- Features (all under `/admin/*`): customer management, tier toggling,
  HCP writeback worker + kill switch, feature flags, audit feed,
  matched-customer drawer (notes, docs, health profile, job
  assignments), and the operator console

### 7. Auth Landing (Two Organic Paths) ✓
- "Reserve Your Spot - $49" → Lead capture modal → Web3Forms
- "Join Free Beta" → Immediate free tier access
- Post-purchase success state strips all marketing
- Free welcome screen shows complete, valuable experience

### 8. Tier-Based Navigation ✓
- Free users see: Dashboard, Schedule, Weather, Coupons, IAQ Store, Utility Tools, Savings Vault, Settings
- VIP users see all of above PLUS: My System, System Insights, Indoor Health, Rewards

### 9. My System Data Hub ✓
- Two-tab Radix interface:
  - **Tab 1 - Comfort Profile**: Age group, activity, health flags, preferred temp/humidity
  - **Tab 2 - System Specs**: CFM, temperatures, static pressure, SEER2, tonnage, etc.
- Empty system specs state shows warm CTA: "Schedule a MeasureQuick Diagnostic"
- Integrates with Happy Number and Mechanical Engine

### 10. Database Operations Layer ✓
- File: `lib/database.ts`
- Functions for CRUD on users, comfort_profiles, system_specs
- Ready for immediate use in components

### 11. Web3Forms Integration ✓
- File: `lib/web3forms.ts`
- Sends lead capture data to your email
- Access key: `NEXT_PUBLIC_WEB3FORMS_KEY`

---

## What's NOT Built (Intentionally)

- ❌ Stripe integration (replaced by HCP + Web3Forms)
- ❌ Automated webhook payment verification (you manually toggle tier)
- ❌ Complex user authentication system (simple tier-based access for beta)
- ❌ Persistent session management (localStorage for MVP, can upgrade to Auth0 later)

---

## File Structure

```
/vercel/share/v0-project/
├── lib/
│   ├── happy-number.ts           # Human Engine
│   ├── hvac-math.ts              # Mechanical Engine
│   ├── user-profile-context.tsx  # Unified state
│   ├── database.ts               # Supabase CRUD
│   ├── web3forms.ts              # Lead capture
│   ├── supabase/
│   │   ├── client.ts
│   │   └── server.ts
│   └── ...
├── components/
│   ├── auth-landing.tsx          # Two-path landing
│   └── admin/                    # /admin console surface
│       ├── admin-sidebar.tsx     # Persistent left nav + mobile sheet
│       ├── matched-customer-detail-drawer.tsx
│       └── ...                   # Section-specific components
│   ├── my-system-page.tsx        # Data hub
│   ├── dashboard-free.tsx        # Free experience
│   ├── dashboard-paid.tsx        # VIP experience
│   ├── system-insights-page.tsx  # Mechanical telemetry
│   ├── indoor-health-page.tsx    # Environmental wellness
│   ├── rewards-page.tsx          # Gamification
│   └── ...
├── app/
│   ├── page.tsx                  # Entry point
│   ├── admin/                    # Admin console (Supabase-Auth gated)
│   │   ├── layout.tsx
│   │   └── */page.tsx            # Section pages
│   ├── tech/                     # Field-tech console
│   ├── api/
│   │   ├── hcp/webhook/          # HCP inbound webhooks
│   │   ├── stripe/webhook/       # Stripe inbound webhooks
│   │   └── internal/hcp/writeback-tick/  # Cron-triggered worker tick
│   └── ...
├── scripts/
│   └── 001_create_tables.sql     # Database migration
└── SETUP_INSTRUCTIONS.md          # You are here
```

---

## Next Actions

1. **Run SQL Migration**: Copy `/scripts/001_create_tables.sql` and execute in Supabase SQL Editor
2. **Set Environment Variables**:
   - `NEXT_PUBLIC_WEB3FORMS_KEY`
   - Supabase, Stripe, HCP, Blob, Cron, and AI Gateway keys — see
     `SETUP_INSTRUCTIONS.md` for the full list. (The legacy
     `INTERNAL_ACCESS_KEY` used by the removed `/internal` surface is
     no longer read anywhere and can be deleted from the project.)
3. **Test Locally**: Run through the complete lead capture → admin tier toggle flow
4. **Deploy to Vercel**: Use "Publish" button in v0
5. **Set Up HCP Templates**: Price book item + SMS template ready to go
6. **Go Live**: Share landing URL with first beta customers

---

## The Three Quality Gates (Perplexity's Checklist)

✓ **The Cloning Test**: System Insights, Indoor Health, Rewards are completely distinct pages with unique purposes and layouts

✓ **The Happy Number Null State**: Paid dashboard shows warm CTA ("Complete your comfort profile") instead of fake data

✓ **The Free Beta Experience**: Free dashboard is complete and valuable. VIP upgrade is a warm invitation at the bottom, not a punishment

---

## Key Principles Followed

- **Moral Rule**: No fake numbers shown to paying customers
- **Operational Integration**: Payment stays in HCP, data stays in Supabase, intelligence stays in the app
- **Simplicity for MVP**: No complex automation, no webhook race conditions, reliable manual workflow
- **Scalability Built In**: When you need recurring billing, add HCP Service Agreements. When you need auth, swap in Supabase Auth. Architecture is ready.

---

You're ready to build. The moral and architectural foundation is solid. Execute with confidence.
