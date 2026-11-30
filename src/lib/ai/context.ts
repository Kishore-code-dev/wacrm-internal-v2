import type { SupabaseClient } from '@supabase/supabase-js'
import type { ChatMessage, ContentPart } from './types'
import { aiContextMessageLimit } from './defaults'

interface DbMessage {
  sender_type: 'customer' | 'agent' | 'bot'
  content_text: string | null
  content_type: string
  media_url: string | null
}

/**
 * Fetch the last N messages of a conversation and map them to the
 * provider-neutral chat shape. Customer messages become `user`; agent
 * and bot messages become `assistant`. Supports multimodal (text + images).
 *
 * Ordered oldest-first (chronological) so the transcript reads
 * naturally and the most recent customer message lands last.
 */
export async function buildConversationContext(
  db: SupabaseClient,
  conversationId: string,
  limit: number = aiContextMessageLimit(),
): Promise<ChatMessage[]> {
  const { data, error } = await db
    .from('messages')
    .select('sender_type, content_text, content_type, media_url')
    .eq('conversation_id', conversationId)
    .in('content_type', ['text', 'image'])
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) throw error

  const rows = ((data ?? []) as DbMessage[]).reverse()
  return rows
    .filter((m) => {
      if (m.content_type === 'text') return m.content_text && m.content_text.trim()
      if (m.content_type === 'image') return m.media_url
      return false
    })
    .map((m) => {
      const role = m.sender_type === 'customer' ? 'user' : 'assistant'
      if (m.content_type === 'text') {
        return { role, content: m.content_text!.trim() }
      }
      // Image message - create multimodal content
      const parts: ContentPart[] = []
      if (m.content_text && m.content_text.trim()) {
        parts.push({ type: 'text', text: m.content_text.trim() })
      }
      if (m.media_url) {
        parts.push({
          type: 'image_url',
          image_url: { url: m.media_url, detail: 'auto' },
        })
      }
      return { role, content: parts.length === 1 && parts[0].type === 'text' ? parts[0].text : parts }
    })
}
