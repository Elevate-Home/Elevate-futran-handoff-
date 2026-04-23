# Elevate Watchdog Beta - Final Setup Instructions

## Database Setup (CRITICAL - Do This First)

### Step 1: Create Supabase Tables

1. Go to your Supabase dashboard: https://app.supabase.com
2. Click "SQL Editor" in the left sidebar
3. Click "New Query"
4. Copy and paste the entire SQL script from `/scripts/001_create_tables.sql`
5. Click "Run"

This creates three tables:
- `users` - Stores tier status and contact info
- `comfort_profiles` - Human Engine data (Happy Number)
- `system_specs` - Mechanical Engine data (system specifications)

### Step 2: Verify Tables Exist

Go to "Table Editor" in Supabase - you should see the three new tables.

---

## Environment Variables Setup

Add these to your Vercel project settings (Settings → Vars):

### Web3Forms Integration
```
NEXT_PUBLIC_WEB3FORMS_KEY=14e1d5f8-56ef-457e-86a0-fa11d263aa26
```

### Admin Access
Admin access is granted by creating a Supabase Auth user and inserting
a row into the `admin_users` table (with a role + per-section grants).
There is no shared password — each admin signs in with their own email
at `/admin`, and `lib/admin-guard.ts` enforces role + section checks on
every server action.

> The legacy `INTERNAL_ACCESS_KEY`-gated `/internal` surface has been
> removed. That env var is no longer read anywhere and can be deleted
> from the Vercel project if it's still set.

### Supabase (Already Added)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

---

## How It Works: The Complete Flow

### 1. **User Clicks "Reserve Your Spot - $49"**
   - Opens a lead capture modal (NOT a payment page)
   - Collects: Name, Email, Phone, Address, ZIP

### 2. **User Submits Form**
   - Web3Forms sends notification to your email
   - User record is created in Supabase with `tier: 'free'` (temp status)
   - User sees: "Hardware Reserved. We'll text you a secure $49 invoice shortly."

### 3. **You Get Web3Forms Notification**
   - Check your email (from the Web3Forms key)
   - You have their name, email, phone, address

### 4. **You Create Invoice in HCP**
   - Open Housecall Pro
   - Create customer profile with their info
   - Add "Watchdog Beta" tag
   - Send $49 invoice via Pay by Text feature
   - They receive secure payment link via SMS

### 5. **Customer Pays**
   - Pays $49 via text link
   - HCP records payment
   - They enter your app as `tier: 'free'` initially

### 6. **You Upgrade Tier in Admin Console**
   - Go to `elevateks.com/admin` (or your domain) and sign in with
     your admin Supabase Auth account
   - Navigate to the Customers section
   - Search for the customer by email/phone
   - Toggle their tier — the change is applied via a server action
     gated by `requireSectionAccess` and recorded in the audit feed

### 7. **Customer Logs Into App**
   - Now sees VIP features: System Insights, Indoor Health, Rewards, My System
   - Can complete comfort profile & system specs
   - Enters Watchdog ecosystem

---

## Testing the Complete Flow Locally

### Test Lead Capture:
1. Start the dev server: `npm run dev`
2. Go to landing page
3. Click "Reserve Your Spot - $49"
4. Fill in fake details
5. Click submit
6. You should see success state
7. Check Web3Forms dashboard (it will show the submission)

### Test Admin Console:
1. Go to `/admin` and sign in with your admin Supabase Auth account
2. Open the Customers section
3. You should see the user you just created
4. Toggle their tier to VIP
5. Confirm the change and the audit-feed entry both appear

### Test User Experience:
1. Go back to landing
2. Click "Join Free Beta"
3. You should see the free dashboard with upgrade banner
4. (Once you upgrade the user in admin, they'd see paid features)

---

## Deployment Checklist

Before pushing live:

- [ ] SQL migrations have been run in Supabase (see `/scripts/*.sql`)
- [ ] Web3Forms key is set in Vercel env vars
- [ ] At least one admin user exists in the `admin_users` table
- [ ] Test flow completed locally
- [ ] Admin console loads at `/admin` and enforces sign-in
- [ ] HCP templates are ready (price book item, SMS template)
- [ ] You can receive email notifications from Web3Forms

---

## Next Steps After First Sales

Once you have your first 5-10 beta reservations:

1. Monitor the Web3Forms notifications
2. Create customers in HCP, send invoices
3. Use the `/admin` console to upgrade tiers after payment
4. Customers complete their "My System" data
5. Start collecting mechanical data for Watchdog calibration

---

## Architecture Summary

| Layer | Handles | Tools |
|-------|---------|-------|
| **Marketing** | Landing, tier selection | Next.js (auth-landing.tsx) |
| **Lead Capture** | Form submission → email | Web3Forms |
| **CRM & Payment** | Customer records, invoicing, payment | Housecall Pro (manual 90s workflow) |
| **User Data** | Profiles, comfort prefs, system specs | Supabase |
| **Intelligence** | Happy Number, mechanical analysis | React Context + local engines |
| **Admin Management** | Tier toggling, user search, audit feed | `/admin` console (Supabase-Auth gated) |

This is clean, simple, and 100% reliable for your 50-home beta.
