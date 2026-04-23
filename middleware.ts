import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  // If env vars aren't available at runtime, just pass through.
  if (!supabaseUrl || !supabaseKey) {
    return supabaseResponse
  }

  // Wrap the entire Supabase call in try/catch so a transient Supabase
  // network error in the Edge runtime can NEVER break the app or cause
  // "Failed to fetch" on the client.
  try {
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    })

    // Refresh the session cookie if expired. Do not run any code between
    // createServerClient and getUser() — this is a Supabase requirement.
    await supabase.auth.getUser()
  } catch (err) {
    // Middleware must never throw in production. Fall through with the
    // original response so the page / auth endpoint can still load.
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    /*
     * Match only page routes that need session refresh. Explicitly exclude:
     * - /api/* (API routes handle their own auth)
     * - /auth/* (Supabase auth callback routes must not be wrapped)
     * - Static assets and Next internals
     *
     * This prevents the middleware from ever touching routes that are
     * critical for sign-in (the form posts directly to supabase.co, which
     * middleware cannot affect — but this is belt-and-suspenders).
     */
    '/((?!api|auth|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
}
