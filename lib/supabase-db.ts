"use server"

import { createClient } from "@/lib/supabase/server"
import type { 
  User, 
  UserUpdate, 
  ComfortProfile, 
  ComfortProfileInsert, 
  ComfortProfileUpdate,
  SystemSpecs,
  SystemSpecsInsert,
  SystemSpecsUpdate 
} from "@/types/supabase"

// ============================================
// USER OPERATIONS
// ============================================

export async function getUserProfile(userId: string): Promise<User | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("id", userId)
    .single()
  
  if (error) {
    console.error("[supabase-db] Error fetching user:", error)
    return null
  }
  return data
}

export async function updateUserProfile(userId: string, updates: UserUpdate): Promise<User | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("users")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", userId)
    .select()
    .single()
  
  if (error) {
    console.error("[supabase-db] Error updating user:", error)
    return null
  }
  return data
}

export async function updateUserHappyNumber(userId: string, happyNumber: number): Promise<boolean> {
  const supabase = await createClient()
  const { error } = await supabase
    .from("users")
    .update({ happy_number: happyNumber, updated_at: new Date().toISOString() })
    .eq("id", userId)
  
  if (error) {
    console.error("[supabase-db] Error updating happy number:", error)
    return false
  }
  return true
}

// ============================================
// COMFORT PROFILE OPERATIONS
// ============================================

export async function getComfortProfile(userId: string): Promise<ComfortProfile | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("comfort_profiles")
    .select("*")
    .eq("user_id", userId)
    .single()
  
  if (error && error.code !== "PGRST116") { // PGRST116 = no rows found
    console.error("[supabase-db] Error fetching comfort profile:", error)
  }
  return data
}

export async function upsertComfortProfile(
  userId: string, 
  profile: ComfortProfileInsert | ComfortProfileUpdate
): Promise<ComfortProfile | null> {
  const supabase = await createClient()
  
  // Check if profile exists
  const existing = await getComfortProfile(userId)
  
  if (existing) {
    // Update existing
    const { data, error } = await supabase
      .from("comfort_profiles")
      .update({ ...profile, last_updated: new Date().toISOString() })
      .eq("user_id", userId)
      .select()
      .single()
    
    if (error) {
      console.error("[supabase-db] Error updating comfort profile:", error)
      return null
    }
    return data
  } else {
    // Insert new
    const { data, error } = await supabase
      .from("comfort_profiles")
      .insert({ user_id: userId, ...profile })
      .select()
      .single()
    
    if (error) {
      console.error("[supabase-db] Error inserting comfort profile:", error)
      return null
    }
    return data
  }
}

// ============================================
// SYSTEM SPECS OPERATIONS
// ============================================

export async function getSystemSpecs(userId: string): Promise<SystemSpecs | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("system_specs")
    .select("*")
    .eq("user_id", userId)
    .single()
  
  if (error && error.code !== "PGRST116") {
    console.error("[supabase-db] Error fetching system specs:", error)
  }
  return data
}

export async function upsertSystemSpecs(
  userId: string,
  specs: SystemSpecsInsert | SystemSpecsUpdate
): Promise<SystemSpecs | null> {
  const supabase = await createClient()
  
  const existing = await getSystemSpecs(userId)
  
  if (existing) {
    const { data, error } = await supabase
      .from("system_specs")
      .update({ ...specs, last_updated: new Date().toISOString() })
      .eq("user_id", userId)
      .select()
      .single()
    
    if (error) {
      console.error("[supabase-db] Error updating system specs:", error)
      return null
    }
    return data
  } else {
    const { data, error } = await supabase
      .from("system_specs")
      .insert({ user_id: userId, airflow_cfm: 400, ...specs })
      .select()
      .single()
    
    if (error) {
      console.error("[supabase-db] Error inserting system specs:", error)
      return null
    }
    return data
  }
}

// ============================================
// ACCOUNT DELETION
// ============================================

export async function deleteUserAccount(userId: string): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()
  
  // Delete from users table (cascades to comfort_profiles and system_specs via FK)
  const { error: userError } = await supabase
    .from("users")
    .delete()
    .eq("id", userId)
  
  if (userError) {
    console.error("[supabase-db] Error deleting user data:", userError)
    return { success: false, error: userError.message }
  }
  
  // Note: Auth user deletion requires admin API - handled separately in a Server Action
  return { success: true }
}

// ============================================
// AVATAR UPLOAD
// ============================================

export async function uploadAvatar(
  userId: string, 
  file: File
): Promise<{ url: string | null; error?: string }> {
  const supabase = await createClient()
  
  const fileExt = file.name.split('.').pop()
  const fileName = `${userId}-${Date.now()}.${fileExt}`
  const filePath = `avatars/${fileName}`
  
  // Upload to storage
  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(filePath, file, { upsert: true })
  
  if (uploadError) {
    console.error("[supabase-db] Error uploading avatar:", uploadError)
    return { url: null, error: uploadError.message }
  }
  
  // Get public URL
  const { data: { publicUrl } } = supabase.storage
    .from("avatars")
    .getPublicUrl(filePath)
  
  // Update user profile with avatar URL
  const { error: updateError } = await supabase
    .from("users")
    .update({ avatar_url: publicUrl, updated_at: new Date().toISOString() })
    .eq("id", userId)
  
  if (updateError) {
    console.error("[supabase-db] Error updating avatar URL:", updateError)
    return { url: null, error: updateError.message }
  }
  
  return { url: publicUrl }
}
