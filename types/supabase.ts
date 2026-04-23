/**
 * Supabase Database Types
 * Matches the actual schema run in Supabase SQL Editor
 */

// ============================================
// ENUMS
// ============================================

export type UserTier = 'free' | 'paid'

// ============================================
// TABLE TYPES
// ============================================

export interface User {
  id: string
  email: string
  tier: UserTier
  full_name: string | null
  avatar_url: string | null
  happy_number: number | null
  referral_code: string | null
  credits: number
  created_at: string
  updated_at: string
}

export interface ComfortProfile {
  id: string
  user_id: string
  preferred_temp: number | null
  preferred_humidity: number | null
  health_conditions: string[] // JSONB array
  last_updated: string
}

export interface SystemSpecs {
  id: string
  user_id: string
  system_type: string | null
  seer2_rating: number | null
  airflow_cfm: number
  static_pressure_pa: number | null
  system_age: number | null
  last_updated: string
}

export interface LoyaltyLedgerEntry {
  id: string
  user_id: string
  credits: number
  type: 'earn' | 'spend' | 'bonus' | 'referral'
  reason: string | null
  created_at: string
  updated_at: string
}

export interface ServiceAppointment {
  id: string
  user_id: string
  service_type: string
  preferred_date: string | null
  preferred_time: string | null
  notes: string | null
  status: 'pending' | 'scheduled' | 'confirmed' | 'completed' | 'cancelled'
  created_at: string
  updated_at: string
}

export interface SavedRebate {
  id: string
  user_id: string
  rebate_id: string | null
  rebate_title: string | null
  provider: string | null
  amount: string | null
  saved_at: string
}

// ============================================
// INPUT TYPES (for inserts/updates)
// ============================================

export type UserUpdate = Partial<Omit<User, 'id' | 'created_at' | 'email'>>

export type ComfortProfileInsert = {
  user_id: string
  preferred_temp?: number | null
  preferred_humidity?: number | null
  health_conditions?: string[]
}
export type ComfortProfileUpdate = Partial<Omit<ComfortProfile, 'id' | 'user_id'>>

export type SystemSpecsInsert = {
  user_id: string
  system_type?: string | null
  seer2_rating?: number | null
  airflow_cfm?: number
  static_pressure_pa?: number | null
  system_age?: number | null
}
export type SystemSpecsUpdate = Partial<Omit<SystemSpecs, 'id' | 'user_id'>>

// ============================================
// DATABASE SCHEMA TYPE
// ============================================

export interface Database {
  public: {
    Tables: {
      users: {
        Row: User
        Insert: Omit<User, 'id' | 'created_at' | 'updated_at'>
        Update: UserUpdate
      }
      comfort_profiles: {
        Row: ComfortProfile
        Insert: ComfortProfileInsert
        Update: ComfortProfileUpdate
      }
      system_specs: {
        Row: SystemSpecs
        Insert: SystemSpecsInsert
        Update: SystemSpecsUpdate
      }
    }
  }
}
