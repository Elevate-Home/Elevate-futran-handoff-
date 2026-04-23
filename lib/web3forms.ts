/**
 * Lightweight update opt-in for paid (already-reserved) users who want to
 * be emailed when VIP features launch on June 13. Intentionally minimal --
 * no phone/address -- since we already have the user's reservation on file
 * and just need to associate this email with the "notify on launch" list.
 *
 * NOTE: Preorder lead capture used to live here as well (submitLeadCapture).
 * That flow now writes to public.preorders via app/actions/preorders.ts so
 * Supabase is the source of truth and a Database Webhook forwards the row
 * to Zapier for HCP customer + invoice creation. See scripts/013_preorders_table.sql.
 */
export async function submitUpdateOptIn(email: string, name?: string): Promise<boolean> {
  try {
    const response = await fetch("https://api.web3forms.com/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        access_key: process.env.NEXT_PUBLIC_WEB3FORMS_KEY,
        subject: "Elevate VIP Launch Updates - Opt-in",
        name: name || "(existing VIP reservation)",
        email,
        message: `Existing paid-tier user requested VIP launch updates via email. Add to the June 13 launch notification list. Email: ${email}`,
      }),
    })
    if (!response.ok) {
      console.error("[v0] Update opt-in submission failed:", response.statusText)
      return false
    }
    const result = await response.json()
    return Boolean(result.success)
  } catch (error) {
    console.error("[v0] Error submitting update opt-in:", error)
    return false
  }
}
