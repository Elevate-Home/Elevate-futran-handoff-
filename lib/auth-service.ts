import { createClient } from '@/lib/supabase/client';
import { normalizeTier, type UserTier } from '@/lib/tier-label';

// Use the unified SSR browser client so sessions are cookie-based
// and work consistently across client components, server components, and custom domains.
function getSupabaseClient() {
  return createClient();
}

// Test account credentials for development
const TEST_ACCOUNT = {
  email: 'test@elevateks.com',
  password: 'ElevateVIP2026',
};

interface SignUpData {
  email: string;
  password: string;
}

interface AuthResult {
  success: boolean;
  user?: any;
  // Full UserTier so staff accounts (admin/employee) signing in via this
  // consumer-path entry round-trip with their actual tier instead of being
  // silently coerced to 'free'. Consumer callers still only branch on
  // 'free' vs 'paid' via `isPaidTier`, so the widening is non-breaking.
  tier?: UserTier;
  isTestAccount?: boolean;
  error?: string;
  debugInfo?: Record<string, any>;
}

// For backwards compatibility
interface SignUpResult {
  success: boolean;
  user?: any;
  error?: string;
}

export async function signUpWithEmail(data: SignUpData): Promise<SignUpResult> {
  try {
    const supabase = getSupabaseClient();

    // Sign up with Supabase Auth
    // The database trigger (handle_new_user) automatically creates the user profile
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email: data.email,
      password: data.password,
    });

    if (authError) {
      console.error('[v0] Supabase auth error:', authError);
      return {
        success: false,
        error: `Auth error: ${authError.message}`,
      };
    }

    if (!authData.user) {
      return {
        success: false,
        error: 'User creation failed - no user returned from Supabase',
      };
    }

    // User profile is created automatically by the database trigger
    // No manual INSERT needed

    return {
      success: true,
      user: authData.user,
    };
  } catch (error: any) {
    console.error('[v0] Sign up error:', error);
    return {
      success: false,
      error: `Signup failed: ${error.message || 'Unknown error'}`,
    };
  }
}

/**
 * Check if credentials match the test account
 */
export function isTestAccount(email: string, password: string): boolean {
  return email === TEST_ACCOUNT.email && password === TEST_ACCOUNT.password;
}

/**
 * Unified login function - handles test bypass and real Supabase auth
 * Returns tier from database for real users
 */
export async function login(email: string, password: string): Promise<AuthResult> {
  try {
    const supabase = getSupabaseClient();

    // Check for test account bypass first
    if (isTestAccount(email, password)) {
      return {
        success: true,
        isTestAccount: true,
        tier: 'paid',
        user: {
          id: 'test-user',
          email: TEST_ACCOUNT.email,
        },
      };
    }

    // Real Supabase authentication
    let data, error
    try {
      const result = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      data = result.data
      error = result.error
    } catch (networkErr: any) {
      // fetch() throws TypeError: "Failed to fetch" when the browser cannot
      // reach Supabase at all. This is a network / CORS / DNS issue, NOT
      // a credentials issue. Surface a clearer message so the user can act.
      console.error('[v0] Network error reaching Supabase:', networkErr)
      return {
        success: false,
        error:
          'Cannot reach authentication server. This is a network issue — verify that app.elevateks.com is listed as an allowed URL in your Supabase dashboard (Authentication → URL Configuration → Redirect URLs), or try a different network / disable any ad blockers.',
        debugInfo: {
          type: 'NETWORK_ERROR',
          name: networkErr?.name ?? null,
          message: networkErr?.message ?? null,
          cause: networkErr?.cause ? String(networkErr.cause) : null,
          stack: networkErr?.stack ?? null,
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'UNDEFINED',
          hasAnonKey: !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
          origin: typeof window !== 'undefined' ? window.location.origin : 'server',
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'n/a',
          online: typeof navigator !== 'undefined' ? navigator.onLine : 'n/a',
          timestamp: new Date().toISOString(),
        },
      }
    }

    if (error) {
      return {
        success: false,
        error: error.message,
        debugInfo: {
          type: 'SUPABASE_AUTH_ERROR',
          name: (error as any)?.name ?? null,
          message: error.message ?? null,
          status: (error as any)?.status ?? null,
          code: (error as any)?.code ?? null,
          details: (error as any)?.details ?? null,
          hint: (error as any)?.hint ?? null,
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'UNDEFINED',
          origin: typeof window !== 'undefined' ? window.location.origin : 'server',
          timestamp: new Date().toISOString(),
        },
      };
    }

    if (!data.user) {
      return {
        success: false,
        error: 'Login failed',
      };
    }

    // Fetch user tier from database
    const { data: userData, error: tierError } = await supabase
      .from('users')
      .select('tier')
      .eq('id', data.user.id)
      .single();

    if (tierError) {
      console.error('[v0] Error fetching user tier:', tierError);
    }

    // `normalizeTier` folds legacy `'vip'` → `'paid'` and maps staff tiers
    // (admin/employee) through as-is. The caller currently only consumes
    // `'free' | 'paid'`, so if a staff account ever signs in this path we
    // surface the raw canonical tier rather than silently downgrading to free.
    const tier = normalizeTier(userData?.tier as string | null | undefined);

    return {
      success: true,
      isTestAccount: false,
      tier,
      user: data.user,
    };
  } catch (error: any) {
    console.error('[v0] Login error:', error);
    return {
      success: false,
      error: error.message || 'An error occurred during login',
      debugInfo: {
        type: 'UNCAUGHT_LOGIN_ERROR',
        name: error?.name ?? null,
        message: error?.message ?? null,
        stack: error?.stack ?? null,
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'UNDEFINED',
        hasAnonKey: !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        origin: typeof window !== 'undefined' ? window.location.origin : 'server',
        timestamp: new Date().toISOString(),
      },
    };
  }
}

/**
 * Legacy signInWithEmail for backwards compatibility
 */
export async function signInWithEmail(
  email: string,
  password: string
): Promise<SignUpResult> {
  const result = await login(email, password);
  return {
    success: result.success,
    user: result.user,
    error: result.error,
  };
}

/**
 * Google OAuth sign-in via Supabase.
 *
 * This is a thin wrapper around `supabase.auth.signInWithOAuth()` that
 * does a full-page redirect to Google's consent screen. After consent,
 * Google redirects the browser back to `/auth/callback` on our origin,
 * which is a route handler that exchanges the PKCE code for a session
 * cookie and then forwards the user to `next` (defaults to `/`).
 *
 * Prerequisites (required for this to actually work in production):
 *
 * 1. **Google Cloud Console:** create an OAuth 2.0 client ID of type
 *    "Web application" and authorize these redirect URIs:
 *        https://<project-ref>.supabase.co/auth/v1/callback
 *    plus any alternative project refs (staging, preview). The consent
 *    screen must also be published (not in Testing mode) or no one
 *    outside the test-user list can sign in.
 *
 * 2. **Supabase dashboard:** Authentication → Providers → Google →
 *    enable + paste the client ID + client secret from step 1. Also
 *    add `https://app.elevateks.com/auth/callback` (plus any preview
 *    origins) to Authentication → URL Configuration → Redirect URLs.
 *
 * 3. **Vercel env var:** set `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED=true`.
 *    Until this flips, the UI hides the Google button so users never
 *    see a dead CTA. (That env read happens in `auth-landing.tsx`.)
 *
 * See `GOOGLE_OAUTH_HANDOFF.md` at the repo root for the operator
 * checklist, including how to verify each piece after it's configured.
 */
export async function signInWithGoogle(
  nextPath: string = '/'
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = getSupabaseClient();
    const origin =
      typeof window !== 'undefined'
        ? window.location.origin
        : (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://app.elevateks.com');

    // We route the Supabase callback (from Google → Supabase → us)
    // back to /auth/callback on *our* origin, carrying the caller's
    // intended destination as `next`. The route handler reads `next`
    // and redirects there after exchanging the code for a session.
    const redirectTo = `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        // `prompt: 'select_account'` forces Google's account-picker even
        // when the user has exactly one Google session. Without it,
        // they'd get silently signed in as whichever account the
        // browser last used, which is surprising on shared machines.
        queryParams: {
          prompt: 'select_account',
        },
      },
    });

    if (error) {
      console.error('[v0] Google OAuth error:', error);
      return {
        success: false,
        error: error.message,
      };
    }

    // `signInWithOAuth` triggers a full-page navigation to Google. The
    // browser leaves this page before `return` lands in any caller, so
    // `success: true` is mostly a type-shape formality.
    return { success: true };
  } catch (error: any) {
    console.error('[v0] Google OAuth exception:', error);
    return {
      success: false,
      error: error?.message ?? 'Google sign-in failed',
    };
  }
}

export async function signOut(): Promise<void> {
  const supabase = getSupabaseClient();
  await supabase.auth.signOut();
}

export async function getCurrentUser() {
  try {
    const supabase = getSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user;
  } catch (error) {
    console.error('[v0] Error getting current user:', error);
    return null;
  }
}

export async function getCurrentUserTier(): Promise<UserTier | null> {
  try {
    const supabase = getSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return null;

    const { data, error } = await supabase
      .from('users')
      .select('tier')
      .eq('id', user.id)
      .single();

    if (error) {
      console.error('[v0] Error fetching user tier:', error);
      return null;
    }

    // Funnel through `normalizeTier` so a legacy 'vip' row lands as 'paid'
    // at this edge, matching every other read in the codebase.
    return normalizeTier(data?.tier as string | null | undefined);
  } catch (error) {
    console.error('[v0] Error in getCurrentUserTier:', error);
    return null;
  }
}
