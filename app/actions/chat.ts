'use server'

import { createClient } from '@/lib/supabase/server'
import type { UIMessage } from 'ai'

/**
 * Returns the user's most recent active conversation, creating one if none exists.
 * Used by every chat surface on mount so all AI instances share one persistent
 * conversation thread per user (persistent memory).
 */
export async function getOrCreateActiveConversation(): Promise<{
  success: boolean
  conversationId?: string
  error?: string
}> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return { success: false, error: 'Not authenticated' }
    }

    // Grab the most recent conversation
    const { data: existing, error: fetchErr } = await supabase
      .from('conversations')
      .select('id')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (fetchErr) {
      console.error('[v0] getOrCreateActiveConversation fetch error:', fetchErr)
      return { success: false, error: fetchErr.message }
    }

    if (existing?.id) {
      return { success: true, conversationId: existing.id }
    }

    // None exists — create one
    const { data: created, error: insertErr } = await supabase
      .from('conversations')
      .insert({
        user_id: user.id,
        title: `Chat ${new Date().toLocaleDateString()}`,
      })
      .select('id')
      .single()

    if (insertErr || !created) {
      console.error('[v0] getOrCreateActiveConversation create error:', insertErr)
      return { success: false, error: insertErr?.message || 'Create failed' }
    }

    return { success: true, conversationId: created.id }
  } catch (err) {
    console.error('[v0] getOrCreateActiveConversation exception:', err)
    return { success: false, error: 'Failed to get conversation' }
  }
}

/**
 * Loads messages for a conversation and returns them in AI SDK 6 UIMessage format
 * (with `parts` array) ready to hydrate `useChat({ messages: ... })`.
 */
export async function getConversationMessages(conversationId: string): Promise<{
  success: boolean
  messages: UIMessage[]
  error?: string
}> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return { success: false, messages: [], error: 'Not authenticated' }
    }

    const { data, error } = await supabase
      .from('chat_messages')
      .select('id, role, content, created_at')
      .eq('conversation_id', conversationId)
      .eq('user_id', user.id)
      .order('created_at', { ascending: true })

    if (error) {
      console.error('[v0] getConversationMessages error:', error)
      return { success: false, messages: [], error: error.message }
    }

    const messages: UIMessage[] = (data || []).map((row: any) => ({
      id: row.id,
      role: row.role as 'user' | 'assistant' | 'system',
      parts: [{ type: 'text', text: row.content ?? '' }],
    }))

    return { success: true, messages }
  } catch (err) {
    console.error('[v0] getConversationMessages exception:', err)
    return { success: false, messages: [], error: 'Failed to load messages' }
  }
}

/**
 * Inserts a single message into chat_messages. Used by /api/chat route for both
 * the incoming user turn and the outgoing assistant turn (via onFinish).
 * Also bumps the parent conversation's updated_at so "most recent" sorting works.
 */
export async function persistChatMessage(params: {
  conversationId: string
  userId: string
  role: 'user' | 'assistant'
  content: string
}): Promise<{ success: boolean; error?: string }> {
  try {
    if (!params.content.trim()) {
      return { success: true } // no-op on empty
    }

    const supabase = await createClient()

    const { error } = await supabase.from('chat_messages').insert({
      user_id: params.userId,
      conversation_id: params.conversationId,
      role: params.role,
      content: params.content,
    })

    if (error) {
      console.error('[v0] persistChatMessage insert error:', error)
      return { success: false, error: error.message }
    }

    // bump conversation timestamp (best-effort, ignore errors)
    await supabase
      .from('conversations')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', params.conversationId)
      .eq('user_id', params.userId)

    return { success: true }
  } catch (err) {
    console.error('[v0] persistChatMessage exception:', err)
    return { success: false, error: 'Failed to persist message' }
  }
}

/**
 * Lists the user's conversations for a history UI. Kept for future use.
 */
export async function getUserConversations() {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return { success: false, conversations: [], error: 'Not authenticated' }
    }

    const { data, error } = await supabase
      .from('conversations')
      .select('id, title, updated_at')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })

    if (error) {
      return { success: false, conversations: [], error: error.message }
    }

    return { success: true, conversations: data || [] }
  } catch (err) {
    console.error('[v0] getUserConversations exception:', err)
    return { success: false, conversations: [], error: 'Failed to fetch' }
  }
}
