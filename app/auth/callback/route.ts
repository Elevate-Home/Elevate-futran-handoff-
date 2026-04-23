import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"

/**
 * Supabase OAuth callback.
 *
 * Flow:
 *   1. User clicks "Continue with Google" in the auth landing page.
 *   2. Browser lands on Google's consent screen.
 *   3. Google → Supabase (`/auth/v1/callback`) → this route with `code`
 *      and optional `next` query parameters.
 *   4. We exchange the PKCE code for a session (Supabase sets cookies
 *      via the server client's cookie bridge).
 *   5. We redirect to `next` if present, else `/`.
 *
 * Safety:
 *   - `next` is always validated to be a same-origin absolute path
 *     (must start with `/` and not `//`), otherwise we ignore it and
 *     fall back to `/`. This blocks open-redirect abuse where an
 *     attacker crafts a URL like
 *       /auth/callback?next=https://evil.example
 *     in a phishing email.
 *   - A missing / mismatched `code` redirects to the auth landing
 *     with an error flag in the query string.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get("code")
  const rawNext = searchParams.get("next") ?? "/"

  // Only accept same-origin relative paths to prevent open-redirect.
  const safeNext = rawNext.startsWith("/") && !rawNext.startsWith("//")
    ? rawNext
    : "/"

  if (!code) {
    return NextResponse.redirect(
      `${origin}/?auth_error=missing_code`,
    )
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.exchangeCodeForSession(code)

  if (error) {
    console.error("[v0] OAuth callback exchange error:", error)
    // Redirect back to the landing with a terse error flag. We don't
    // surface the raw message to the URL — that can leak provider
    // internals. The landing page can read `auth_error` and render a
    // friendly "Sign-in failed, try again" panel.
    return NextResponse.redirect(
      `${origin}/?auth_error=exchange_failed`,
    )
  }

  return NextResponse.redirect(`${origin}${safeNext}`)
}
