import { createClient } from '@/lib/supabase/client'

export interface User {
  id: string
  email: string
  name?: string
  phone?: string
  address?: string
  tier: 'free' | 'paid'
  created_at: string
  updated_at: string
}

export interface ComfortProfile {
  id: string
  user_id: string
  preferred_temp?: number
  preferred_humidity?: number
  age_group?: string
  activity_level?: string
  health_flags?: string[]
  happy_number?: number
  created_at: string
  updated_at: string
}

export interface SystemSpecs {
  id: string
  user_id: string
  cfm?: number
  supply_temp?: number
  return_temp?: number
  supply_humidity?: number
  return_humidity?: number
  static_pressure?: number
  system_type?: string
  system_age?: number
  seer2?: number
  hspf2?: number
  afue?: number
  filter_type?: string
  tonnage?: number
  created_at: string
  updated_at: string
}

// User operations
export async function createUser(userData: {
  email: string
  name: string
  phone: string
  address: string
  tier?: 'free' | 'paid'
}): Promise<User | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('users')
    .insert([{
      email: userData.email,
      name: userData.name,
      phone: userData.phone,
      address: userData.address,
      tier: userData.tier || 'free',
    }])
    .select()
    .single()

  if (error) {
    console.error('[v0] Error creating user:', error)
    return null
  }
  return data as User
}

export async function getUserByEmail(email: string): Promise<User | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('email', email)
    .single()

  if (error) {
    console.error('[v0] Error fetching user:', error)
    return null
  }
  return data as User
}

export async function getUserById(id: string): Promise<User | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', id)
    .single()

  if (error) {
    console.error('[v0] Error fetching user:', error)
    return null
  }
  return data as User
}

export async function updateUserTier(userId: string, tier: 'free' | 'paid'): Promise<User | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('users')
    .update({ tier })
    .eq('id', userId)
    .select()
    .single()

  if (error) {
    console.error('[v0] Error updating user tier:', error)
    return null
  }
  return data as User
}

export async function getAllUsers(): Promise<User[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[v0] Error fetching users:', error)
    return []
  }
  return data as User[]
}

// Comfort Profile operations
export async function createComfortProfile(userId: string, profileData: Partial<ComfortProfile>): Promise<ComfortProfile | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('comfort_profiles')
    .insert([{
      user_id: userId,
      ...profileData,
    }])
    .select()
    .single()

  if (error) {
    console.error('[v0] Error creating comfort profile:', error)
    return null
  }
  return data as ComfortProfile
}

export async function getComfortProfile(userId: string): Promise<ComfortProfile | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('comfort_profiles')
    .select('*')
    .eq('user_id', userId)
    .single()

  if (error) {
    if (error.code === 'PGRST116') {
      return null // No row found
    }
    console.error('[v0] Error fetching comfort profile:', error)
    return null
  }
  return data as ComfortProfile
}

export async function updateComfortProfile(userId: string, profileData: Partial<ComfortProfile>): Promise<ComfortProfile | null> {
  const supabase = createClient()
  
  const existing = await getComfortProfile(userId)
  if (!existing) {
    return createComfortProfile(userId, profileData)
  }

  const { data, error } = await supabase
    .from('comfort_profiles')
    .update(profileData)
    .eq('user_id', userId)
    .select()
    .single()

  if (error) {
    console.error('[v0] Error updating comfort profile:', error)
    return null
  }
  return data as ComfortProfile
}

// System Specs operations
export async function createSystemSpecs(userId: string, specsData: Partial<SystemSpecs>): Promise<SystemSpecs | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('system_specs')
    .insert([{
      user_id: userId,
      ...specsData,
    }])
    .select()
    .single()

  if (error) {
    console.error('[v0] Error creating system specs:', error)
    return null
  }
  return data as SystemSpecs
}

export async function getSystemSpecs(userId: string): Promise<SystemSpecs | null> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('system_specs')
    .select('*')
    .eq('user_id', userId)
    .single()

  if (error) {
    if (error.code === 'PGRST116') {
      return null // No row found
    }
    console.error('[v0] Error fetching system specs:', error)
    return null
  }
  return data as SystemSpecs
}

export async function updateSystemSpecs(userId: string, specsData: Partial<SystemSpecs>): Promise<SystemSpecs | null> {
  const supabase = createClient()
  
  const existing = await getSystemSpecs(userId)
  if (!existing) {
    return createSystemSpecs(userId, specsData)
  }

  const { data, error } = await supabase
    .from('system_specs')
    .update(specsData)
    .eq('user_id', userId)
    .select()
    .single()

  if (error) {
    console.error('[v0] Error updating system specs:', error)
    return null
  }
  return data as SystemSpecs
}
