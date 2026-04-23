# Google OAuth Sign-In — Operator Handoff

The code for "Continue with Google" / "Sign up with Google" is shipped
and tested, but it will **not** function until the three configuration
steps below are completed. The button is feature-flagged so it stays
hidden until step 3 flips the env var. Users will never see a dead CTA.

This document is for Futran (or anyone running the external
configuration). v0 cannot perform any of these steps — they all
require console access to Google Cloud, Supabase, and Vercel.

---

## What's already shipped in the code

- `lib/auth-service.ts` — `signInWithGoogle(nextPath)` helper that calls
  `supabase.auth.signInWithOAuth({ provider: 'google', ... })` with a
  PKCE redirect back to our origin.
- `app/auth/callback/route.ts` — server-side route handler that
  exchanges the OAuth code for a session cookie and forwards the user
  to their intended destination (open-redirect-protected).
- `components/auth-landing.tsx` — renders a "Continue with Google"
  button in both the Login and Sign-up modals, feature-flagged by
  `process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === "true"`.

No further code changes are required. The checklist below is purely
external configuration.

---

## Step 1 — Google Cloud Console

1. Open [Google Cloud Console](https://console.cloud.google.com/)
   and select the Elevate project (create one if it doesn't exist).
2. **APIs & Services → OAuth consent screen**
   - User type: `External`.
   - App name: `Elevate Heating & Cooling`.
   - User support email: `support@elevateks.com`.
   - App logo: upload the Elevate logo (square, ≥120×120 px).
   - Authorized domains: add `elevateks.com` and
     `<project-ref>.supabase.co`.
   - Developer contact: `support@elevateks.com`.
   - **Publish the app** (don't leave it in Testing mode — only listed
     test users can sign in otherwise).
3. **APIs & Services → Credentials → Create Credentials → OAuth client ID**
   - Application type: `Web application`.
   - Name: `Elevate Web (Production)`.
   - Authorized JavaScript origins:
     - `https://app.elevateks.com`
     - `https://elevateks.com` _(if the root domain is user-facing)_
     - any preview origins you want to allow (optional)
   - Authorized redirect URIs (exact, trailing slash matters):
     - `https://<project-ref>.supabase.co/auth/v1/callback`
       _(This is Supabase's well-known callback. Replace
       `<project-ref>` with the actual ref from your Supabase dashboard
       → Project Settings → General. Example:
       `https://abcdxyzpqrst.supabase.co/auth/v1/callback`.)_
4. Click **Create**. Copy the `Client ID` and `Client Secret` — you'll
   paste them into Supabase next.

**Verify:** the credentials page should list the new client with
"Web application" type and the Supabase callback URL visible in the
"Authorized redirect URIs" column.

---

## Step 2 — Supabase Dashboard

1. Open the Supabase project used by
   `NEXT_PUBLIC_SUPABASE_URL` (check Vercel → Settings → Environment
   Variables if unsure which project ref that points to).
2. **Authentication → Providers → Google**
   - Toggle **Enable Sign in with Google** ON.
   - Paste the `Client ID` from step 1.4.
   - Paste the `Client Secret` from step 1.4.
   - Leave "Skip nonce check" OFF (default).
   - Save.
3. **Authentication → URL Configuration**
   - Site URL: `https://app.elevateks.com`.
   - Redirect URLs (add each on its own line — wildcards allowed):
     - `https://app.elevateks.com/auth/callback`
     - `https://app.elevateks.com/**` _(covers any `?next=` target)_
     - `http://localhost:3000/auth/callback` _(optional — local dev)_
   - Save.

**Verify:** Authentication → Providers → Google should show a green
"Enabled" badge. The redirect URL list should contain
`/auth/callback` on the production origin.

---

## Step 3 — Vercel Environment Variable

1. Open [Vercel](https://vercel.com/) → the
   `elevate-home-preorder-app` project → **Settings → Environment
   Variables**.
2. Add (or update) the variable:
   - Key: `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED`
   - Value: `true`
   - Environments: **Production**, and **Preview** if you want
     previews to expose the button too.
3. Redeploy (Vercel will prompt; alternatively trigger a redeploy of
   the current main branch).

**Why `NEXT_PUBLIC_`?** The flag is read inside
`components/auth-landing.tsx`, which is a client component. Next.js
only exposes env vars to the browser when they start with
`NEXT_PUBLIC_`. Leaving this off means the button stays hidden — a
safe default.

---

## Step 4 — Verify end-to-end

After the redeploy, on `https://app.elevateks.com`:

1. Open the auth landing and click **Login**.
2. Confirm the "Continue with Google" button is visible below the
   email/password fields (separated by an "or" divider).
3. Click it.
4. You should be sent to `accounts.google.com` with Google's
   account-picker (because `prompt: 'select_account'` is always set).
5. Pick an account. Google → Supabase
   (`/auth/v1/callback`) → your origin (`/auth/callback?next=/`) →
   the consumer dashboard (tier defaults to `free` on first sign-in).
6. Refresh the page. You should still be signed in (cookie-backed
   session was set by the `/auth/callback` route handler).

**Sign-up variant:** on the "Create Your Free Account" modal, the
same button appears labeled "Sign up with Google". Supabase treats
the first-time OAuth grant as signup automatically — our
`handle_new_user` database trigger populates `public.users` with
`tier='free'`, matching the existing email-signup flow.

---

## Troubleshooting

If the button is visible but clicking it errors out:

| Symptom                                                      | Likely cause                                                              | Fix                                                                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| "Unsupported provider: provider is not enabled"              | Supabase Google provider toggle is OFF                                    | Step 2.2 — flip it on, save, redeploy.                                                     |
| Google screen shows "Error 400: redirect_uri_mismatch"       | Supabase callback not in Google's authorized redirect URIs                | Step 1.3 — add `https://<project-ref>.supabase.co/auth/v1/callback` exactly.               |
| Lands on `/?auth_error=exchange_failed` after Google consent | Site URL / Redirect URLs mismatch on the Supabase side                    | Step 2.3 — add `https://app.elevateks.com/auth/callback`.                                  |
| Button still hidden after redeploy                           | Env var didn't propagate (NEXT_PUBLIC_ vars require redeploy, not reload) | Step 3.3 — trigger a fresh deploy.                                                         |
| Users get "access blocked — unverified app"                  | OAuth consent screen is still in Testing mode                             | Step 1.2 — hit Publish.                                                                    |
| Lands on `/?auth_error=missing_code`                         | Something intercepted the query params (proxy, adblock)                   | Confirm the production origin serves `/auth/callback` with the `code` param reaching Next. |

---

## Rolling back

To disable Google sign-in in an emergency (e.g., OAuth compromise or
a policy issue) without a code deploy:

- Flip `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED=false` in Vercel **and**
  redeploy. The button disappears and existing sessions remain valid.
- Or: in Supabase → Authentication → Providers → Google, toggle
  "Enable" OFF. The button stays visible until the next Vercel deploy
  but will error (with the "provider is not enabled" message) instead
  of actually granting a session.

Prefer the Vercel env flip — it's atomic and invisible to users.
