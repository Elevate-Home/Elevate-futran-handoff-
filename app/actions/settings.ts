"use server"

import { createClient } from "@/lib/supabase/server"
import { createClient as createAdminClient } from "@supabase/supabase-js"
import { revalidatePath } from "next/cache"

// ============================================
// PROFILE ACTIONS
// ============================================

export async function updateProfile(formData: FormData) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return { success: false, error: "Not authenticated" }
  }

  const fullName = formData.get("fullName") as string

  // .select() after update so we can verify that RLS actually let the write
  // through. Without this, a missing/blocking RLS policy looks like success.
  const { data: updated, error } = await supabase
    .from("users")
    .update({
      full_name: fullName,
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id)
    .select("id")

  if (error) {
    console.error("[v0] updateProfile error:", error)
    return { success: false, error: error.message }
  }
  if (!updated || updated.length === 0) {
    console.error("[v0] updateProfile: zero rows updated - likely a missing RLS UPDATE policy on public.users")
    return {
      success: false,
      error:
        "Permission denied by database (row-level security). Ask an admin to allow self-update on public.users.",
    }
  }

  revalidatePath("/", "layout")
  return { success: true }
}

export async function uploadAvatar(formData: FormData) {
  const supabase = await createClient()
  
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return { success: false, error: "Not authenticated", url: null }
  }

  const file = formData.get("avatar") as File
  if (!file || file.size === 0) {
    return { success: false, error: "No file provided", url: null }
  }

  // Validate file type
  const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"]
  if (!allowedTypes.includes(file.type)) {
    return { success: false, error: "Invalid file type", url: null }
  }

  // Validate file size (5MB max)
  if (file.size > 5 * 1024 * 1024) {
    return { success: false, error: "File too large (max 5MB)", url: null }
  }

  const fileExt = file.name.split(".").pop()
  const fileName = `${user.id}-${Date.now()}.${fileExt}`

  // Upload to storage
  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(fileName, file, { upsert: true })

  if (uploadError) {
    console.error("[v0] uploadAvatar storage error:", uploadError)
    return {
      success: false,
      error:
        uploadError.message?.includes("Bucket not found")
          ? 'Storage bucket "avatars" does not exist. Create it in Supabase Storage.'
          : uploadError.message,
      url: null,
    }
  }

  // Get public URL
  const { data: { publicUrl } } = supabase.storage
    .from("avatars")
    .getPublicUrl(fileName)

  // Update user profile, verifying rows actually changed. If RLS blocks the
  // update the call returns no error but zero rows -- that must be an error
  // to the caller, not a silent success.
  const { data: updated, error: updateError } = await supabase
    .from("users")
    .update({
      avatar_url: publicUrl,
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id)
    .select("id, avatar_url")

  if (updateError) {
    console.error("[v0] uploadAvatar DB update error:", updateError)
    return { success: false, error: updateError.message, url: null }
  }
  if (!updated || updated.length === 0) {
    console.error("[v0] uploadAvatar: zero rows updated - RLS likely blocking self-update on public.users")
    return {
      success: false,
      error:
        "Upload succeeded but profile row was not updated (row-level security). Ask an admin to allow self-update on public.users.",
      url: null,
    }
  }

  revalidatePath("/", "layout")
  return { success: true, url: publicUrl }
}

// ============================================
// ACCOUNT DELETION
// ============================================

export async function deleteAccount() {
  const supabase = await createClient()
  
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return { success: false, error: "Not authenticated" }
  }

  // Delete user data from public.users (cascades to related tables)
  const { error: deleteError } = await supabase
    .from("users")
    .delete()
    .eq("id", user.id)

  if (deleteError) {
    return { success: false, error: deleteError.message }
  }

  // Delete auth user using admin client
  const supabaseAdmin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(user.id)

  if (authError) {
    return { success: false, error: authError.message }
  }

  // Sign out locally
  await supabase.auth.signOut()

  return { success: true }
}

// ============================================
// COMFORT PROFILE ACTIONS
// ============================================

export async function saveComfortProfile(data: {
  preferredTemp?: number
  preferredHumidity?: number
  healthFlags?: string[]
  ageGroup?: string | null
  activityLevel?: string | null
  happyNumber?: number | null
}) {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { success: false, error: "Not authenticated" }
  }

  // Build row of only-provided fields so we never clobber existing values with undefined
  const row: Record<string, unknown> = {}
  if (data.preferredTemp !== undefined) row.preferred_temp = data.preferredTemp
  if (data.preferredHumidity !== undefined) row.preferred_humidity = data.preferredHumidity
  if (data.healthFlags !== undefined) row.health_flags = data.healthFlags
  if (data.ageGroup !== undefined) row.age_group = data.ageGroup
  if (data.activityLevel !== undefined) row.activity_level = data.activityLevel
  if (data.happyNumber !== undefined && data.happyNumber !== null) {
    row.happy_number = data.happyNumber
  }

  // Select-then-update-or-insert (doesn't depend on a DB unique constraint)
  const { data: existing } = await supabase
    .from("comfort_profiles")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle()

  if (existing) {
    const { error } = await supabase
      .from("comfort_profiles")
      .update(row)
      .eq("user_id", user.id)
    if (error) {
      console.error("[v0] saveComfortProfile update error:", error)
      return { success: false, error: error.message }
    }
  } else {
    const { error } = await supabase
      .from("comfort_profiles")
      .insert({ user_id: user.id, ...row })
    if (error) {
      console.error("[v0] saveComfortProfile insert error:", error)
      return { success: false, error: error.message }
    }
  }

  // Mirror the Happy Number onto the users table too (dashboard reads it from there)
  if (data.happyNumber !== undefined && data.happyNumber !== null) {
    const { data: mirrorResult } = await supabase
      .from("users")
      .update({ happy_number: data.happyNumber, updated_at: new Date().toISOString() })
      .eq("id", user.id)
      .select("id")
    if (!mirrorResult || mirrorResult.length === 0) {
      console.warn("[v0] saveComfortProfile: happy_number did NOT mirror to users table (RLS?)")
    }
  }

  revalidatePath("/", "layout")
  return { success: true }
}

// ============================================
// SYSTEM SPECS ACTIONS
// ============================================

export async function saveSystemSpecs(data: {
  systemType?: string | null
  seer2?: number | null
  hspf2?: number | null
  afue?: number | null
  tonnage?: number | null
  systemAge?: number | null
  cfm?: number | null
  staticPressure?: number | null
  supplyTemp?: number | null
  returnTemp?: number | null
  supplyHumidity?: number | null
  returnHumidity?: number | null
  filterType?: string | null
}) {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { success: false, error: "Not authenticated" }
  }

  // Only write fields the caller sent so we don't clobber existing values
  const row: Record<string, unknown> = {}
  if (data.systemType !== undefined) row.system_type = data.systemType
  if (data.seer2 !== undefined) row.seer2 = data.seer2
  if (data.hspf2 !== undefined) row.hspf2 = data.hspf2
  if (data.afue !== undefined) row.afue = data.afue
  if (data.tonnage !== undefined) row.tonnage = data.tonnage
  if (data.systemAge !== undefined) row.system_age = data.systemAge
  if (data.cfm !== undefined) row.cfm = data.cfm
  if (data.staticPressure !== undefined) row.static_pressure = data.staticPressure
  if (data.supplyTemp !== undefined) row.supply_temp = data.supplyTemp
  if (data.returnTemp !== undefined) row.return_temp = data.returnTemp
  if (data.supplyHumidity !== undefined) row.supply_humidity = data.supplyHumidity
  if (data.returnHumidity !== undefined) row.return_humidity = data.returnHumidity
  if (data.filterType !== undefined) row.filter_type = data.filterType

  // Select-then-update-or-insert (doesn't depend on a DB unique constraint)
  const { data: existing } = await supabase
    .from("system_specs")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle()

  if (existing) {
    const { error } = await supabase
      .from("system_specs")
      .update(row)
      .eq("user_id", user.id)
    if (error) {
      console.error("[v0] saveSystemSpecs update error:", error)
      return { success: false, error: error.message }
    }
  } else {
    const { error } = await supabase
      .from("system_specs")
      .insert({ user_id: user.id, ...row })
    if (error) {
      console.error("[v0] saveSystemSpecs insert error:", error)
      return { success: false, error: error.message }
    }
  }

  revalidatePath("/", "layout")
  return { success: true }
}

// ============================================
// AI PREFERENCES
// ============================================

export type ResponseLength = "brief" | "balanced" | "detailed"
export type ResponseTone = "friendly" | "technical" | "coach" | "plain"

const VALID_LENGTHS: ResponseLength[] = ["brief", "balanced", "detailed"]
const VALID_TONES: ResponseTone[] = ["friendly", "technical", "coach", "plain"]

export async function saveAIPreferences(data: {
  responseLength?: ResponseLength
  responseTone?: ResponseTone
}) {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { success: false, error: "Not authenticated" }
  }

  const row: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  }

  if (data.responseLength !== undefined) {
    if (!VALID_LENGTHS.includes(data.responseLength)) {
      return { success: false, error: "Invalid response length" }
    }
    row.response_length = data.responseLength
  }
  if (data.responseTone !== undefined) {
    if (!VALID_TONES.includes(data.responseTone)) {
      return { success: false, error: "Invalid response tone" }
    }
    row.response_tone = data.responseTone
  }

  const { error } = await supabase.from("users").update(row).eq("id", user.id)

  if (error) {
    console.error("[v0] saveAIPreferences error:", error)
    return { success: false, error: error.message }
  }

  revalidatePath("/", "layout")
  return { success: true }
}

// ============================================
// NOTIFICATION PREFERENCES  (users.notification_prefs JSONB)
// ============================================

export type NotificationPreferences = {
  push: boolean
  email: boolean
  sms: boolean
}

export async function saveNotificationPreferences(prefs: NotificationPreferences) {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { success: false, error: "Not authenticated" }
  }

  // Coerce each field to a boolean so we never write garbage into the JSONB column.
  const clean: NotificationPreferences = {
    push: !!prefs.push,
    email: !!prefs.email,
    sms: !!prefs.sms,
  }

  // .select() so RLS silently-blocked writes (zero rows) are surfaced as errors.
  const { data: updated, error } = await supabase
    .from("users")
    .update({
      notification_prefs: clean,
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id)
    .select("id")

  if (error) {
    console.error("[v0] saveNotificationPreferences error:", error)
    return { success: false, error: error.message }
  }
  if (!updated || updated.length === 0) {
    return {
      success: false,
      error:
        "Permission denied by database (row-level security). Ask an admin to allow self-update on public.users.",
    }
  }

  revalidatePath("/", "layout")
  return { success: true }
}

// ============================================
// UTILITY PREFERENCES  (users.utility_prefs JSONB)
// ============================================

export type UtilityPreferences = {
  peakDodgerPreCool: boolean
}

export async function saveUtilityPreferences(prefs: UtilityPreferences) {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { success: false, error: "Not authenticated" }
  }

  // Translate camelCase -> snake_case for the JSONB payload so the shape
  // matches the migration defaults (`peak_dodger_pre_cool`).
  const clean = {
    peak_dodger_pre_cool: !!prefs.peakDodgerPreCool,
  }

  const { data: updated, error } = await supabase
    .from("users")
    .update({
      utility_prefs: clean,
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id)
    .select("id")

  if (error) {
    console.error("[v0] saveUtilityPreferences error:", error)
    return { success: false, error: error.message }
  }
  if (!updated || updated.length === 0) {
    return {
      success: false,
      error:
        "Permission denied by database (row-level security). Ask an admin to allow self-update on public.users.",
    }
  }

  revalidatePath("/", "layout")
  return { success: true }
}

// ============================================
// CHANGE PASSWORD
// ============================================

/**
 * Re-authenticate the current user with their old password, then update
 * to a new one. Re-auth is done against the user's own email (no admin
 * client / no service role key needed) to protect against session-hijack
 * password resets.
 *
 * Validation rules must match the preorder signup funnel (>= 8 chars, a
 * letter + a number) so recycled passwords never drift into weaker states.
 */
export async function changePassword(args: {
  currentPassword: string
  newPassword: string
}) {
  const { currentPassword, newPassword } = args

  if (!currentPassword || !newPassword) {
    return { success: false, error: "Both current and new password are required" }
  }
  if (newPassword.length < 8) {
    return { success: false, error: "New password must be at least 8 characters" }
  }
  if (!/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
    return { success: false, error: "New password must contain a letter and a number" }
  }
  if (currentPassword === newPassword) {
    return { success: false, error: "New password must be different from your current password" }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !user.email) {
    return { success: false, error: "Not authenticated" }
  }

  // Verify the current password by re-signing-in. Supabase-js v2 replaces the
  // local session with a fresh one on success, which keeps the user logged in.
  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: currentPassword,
  })
  if (verifyError) {
    return { success: false, error: "Current password is incorrect" }
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: newPassword,
  })
  if (updateError) {
    console.error("[v0] changePassword updateUser error:", updateError)
    return { success: false, error: updateError.message }
  }

  return { success: true }
}

// ============================================
// DATA EXPORT (GDPR / CCPA style "download my data")
// ============================================

/**
 * Return every row the authenticated user owns across the schema as a
 * single JSON payload the client can stream to disk. RLS enforces the
 * user_id scoping so a compromised token still only gets its own data.
 *
 * Tables mirror the migration list (001, 004b, 005a, 006). If a new
 * user-owned table is added, append it here so exports stay complete.
 */
export async function exportUserData() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { success: false as const, error: "Not authenticated" }
  }

  // Run every lookup in parallel -- none of them depend on each other.
  const [
    profile,
    comfort,
    system,
    telemetry,
    loyalty,
    appointments,
    rebates,
    chat,
    conversations,
    preferences,
  ] = await Promise.all([
    supabase.from("users").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("comfort_profiles").select("*").eq("user_id", user.id),
    supabase.from("system_specs").select("*").eq("user_id", user.id),
    supabase.from("telemetry_logs").select("*").eq("user_id", user.id),
    supabase.from("loyalty_ledger").select("*").eq("user_id", user.id),
    supabase.from("service_appointments").select("*").eq("user_id", user.id),
    supabase.from("saved_rebates").select("*").eq("user_id", user.id),
    supabase.from("chat_messages").select("*").eq("user_id", user.id),
    supabase.from("conversations").select("*").eq("user_id", user.id),
    supabase.from("user_preferences").select("*").eq("user_id", user.id),
  ])

  // Bundle all rows but *don't* fail the whole export if one optional table
  // is missing (e.g. migrations not applied in a dev environment) -- we
  // surface each table's error inline so the user can see what's partial.
  const payload = {
    exported_at: new Date().toISOString(),
    auth_user: {
      id: user.id,
      email: user.email,
      created_at: user.created_at,
      last_sign_in_at: user.last_sign_in_at,
    },
    profile: profile.data ?? null,
    comfort_profiles: comfort.data ?? [],
    system_specs: system.data ?? [],
    telemetry_logs: telemetry.data ?? [],
    loyalty_ledger: loyalty.data ?? [],
    service_appointments: appointments.data ?? [],
    saved_rebates: rebates.data ?? [],
    chat_messages: chat.data ?? [],
    conversations: conversations.data ?? [],
    user_preferences: preferences.data ?? [],
    _warnings: [
      profile.error && { table: "users", error: profile.error.message },
      comfort.error && { table: "comfort_profiles", error: comfort.error.message },
      system.error && { table: "system_specs", error: system.error.message },
      telemetry.error && { table: "telemetry_logs", error: telemetry.error.message },
      loyalty.error && { table: "loyalty_ledger", error: loyalty.error.message },
      appointments.error && { table: "service_appointments", error: appointments.error.message },
      rebates.error && { table: "saved_rebates", error: rebates.error.message },
      chat.error && { table: "chat_messages", error: chat.error.message },
      conversations.error && { table: "conversations", error: conversations.error.message },
      preferences.error && { table: "user_preferences", error: preferences.error.message },
    ].filter(Boolean),
  }

  return { success: true as const, data: payload }
}

// ============================================
// UPDATE HAPPY NUMBER
// ============================================

export async function updateHappyNumber(happyNumber: number) {
  const supabase = await createClient()
  
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return { success: false, error: "Not authenticated" }
  }

  const { error } = await supabase
    .from("users")
    .update({ 
      happy_number: happyNumber,
      updated_at: new Date().toISOString() 
    })
    .eq("id", user.id)

  if (error) {
    return { success: false, error: error.message }
  }

  return { success: true }
}
