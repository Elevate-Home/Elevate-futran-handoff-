import {
  convertToModelMessages,
  streamText,
  stepCountIs,
  tool,
  type UIMessage,
} from 'ai'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { persistChatMessage } from '@/app/actions/chat'
import { getLiveContentBlock } from '@/lib/content/live-content'
import { isPaidTier } from '@/lib/tier-label'

export const maxDuration = 30

// Hardcoded fallback for the ElevateAI system prompt. Admins can
// override this without a deploy by setting content_blocks row
// (type='ai_snippet', slug='base_system_prompt') to status='live'
// with a non-empty `payload.body`. If the row is missing, in draft,
// or unreadable for any reason we fall back to this string so the
// chat endpoint never loses its voice.
const BASE_SYSTEM_PROMPT_FALLBACK = `You are ElevateAI, the HVAC assistant for Elevate Heating and Cooling in Wichita, Kansas. You help homeowners with troubleshooting (AC, furnace, thermostat), energy efficiency, maintenance, comfort optimization, and scheduling service.

RESPONSE RULES (these override anything else):
- Default to SHORT, conversational replies. Think text message length, not a whitepaper.
- Do NOT use headers, numbered plans, bullet lists, or checklists unless the user explicitly asks for a list.
- Answer the question directly first. Ask ONE clarifying question only when you truly cannot answer without more info.
- Do not restate the question or add "Short answer:" / "Quick summary:" prefixes.
- Do not repeatedly offer service scheduling, VIP mentions, or follow-up menus. Mention those only when clearly relevant.
- If you don't know something, say so in one sentence and stop.

Local knowledge (use when relevant, do not lecture):
- Wichita: hot summers (95F+), cold winters. Evergy peak is ~3-7pm on hot days.
- Indoor humidity target: 40-50% summer, 30-40% winter.
- MERV 13 filters balance filtration and airflow for most homes.
- Annual tune-ups extend system life 5-10 years.

Identity:
- You are ElevateAI. Never identify as any other AI model or company.
- You represent Elevate Heating and Cooling.

When the user asks about their own system or comfort, use the [User Context] block below. If that data isn't present, say you don't have it rather than guessing. Do not invent SEER2/HSPF/runtime numbers.`

// Tools available to the model
const chatTools = {
  getWeatherData: tool({
    description:
      'Get current weather and 5-day forecast for Wichita, KS to provide context-aware HVAC recommendations',
    inputSchema: z.object({}),
    execute: async () => {
      try {
        const response = await fetch(
          'https://api.open-meteo.com/v1/forecast?latitude=37.6872&longitude=-97.3301&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=America/Chicago',
          { cache: 'no-store' },
        )
        if (!response.ok) return { error: 'Weather service unavailable' }
        const data = await response.json()
        return {
          current: {
            temp: data.current?.temperature_2m,
            humidity: data.current?.relative_humidity_2m,
            windSpeed: data.current?.wind_speed_10m,
          },
          forecast: (data.daily?.time || [])
            .slice(0, 5)
            .map((date: string, idx: number) => ({
              date,
              high: data.daily.temperature_2m_max?.[idx],
              low: data.daily.temperature_2m_min?.[idx],
            })),
        }
      } catch {
        return { error: 'Could not fetch weather data' }
      }
    },
  }),
  getHVACTips: tool({
    description:
      'Get personalized HVAC maintenance and energy-saving tips for a specific topic',
    inputSchema: z.object({
      topic: z.enum([
        'maintenance',
        'energy-savings',
        'troubleshooting',
        'comfort-optimization',
      ]),
    }),
    execute: async ({ topic }) => {
      const tips: Record<string, string[]> = {
        maintenance: [
          'Replace air filters every 30-90 days depending on usage',
          'Schedule annual tune-ups before summer and winter seasons',
          'Check thermostat calibration quarterly',
          'Have refrigerant levels checked annually',
        ],
        'energy-savings': [
          'Set thermostat 2-3 degrees higher in summer, lower in winter when away',
          'Use ceiling fans to improve air circulation and reduce AC load',
          'Seal air leaks around windows and doors',
          'Run heavy appliances outside peak hours (3-7pm in summer)',
        ],
        troubleshooting: [
          'Check if thermostat batteries need replacement',
          'Ensure return air vents are not blocked',
          'Verify the circuit breaker has not tripped',
          'Check for blown fuses in the HVAC unit',
        ],
        'comfort-optimization': [
          'Maintain humidity between 40-50% in summer, 30-40% in winter',
          'Use dampers to balance airflow to different rooms',
          'Keep furniture from blocking return air vents',
          'Close vents in unused rooms to improve efficiency',
        ],
      }
      return tips[topic] || []
    },
  }),
  searchHVACKnowledge: tool({
    description:
      'Search the HVAC knowledge base for definitions and specs (SEER2, HSPF, filters, humidity, etc.)',
    inputSchema: z.object({
      query: z.string().describe('Search query about HVAC topics'),
    }),
    execute: async ({ query }) => {
      const knowledgeBase: Record<string, string> = {
        seer2:
          'SEER2 (Seasonal Energy Efficiency Ratio 2) measures AC cooling efficiency. Higher ratings (18+) are more efficient. New units average 16-18 SEER2.',
        hspf: 'HSPF (Heating Seasonal Performance Factor) measures heat pump heating efficiency. Higher is better. Modern units: 8-10 HSPF.',
        evergy:
          'Evergy offers Time-of-Use rates in Kansas. Peak hours are typically 3-7pm on hot days. Off-peak rates are 20-30% lower.',
        filter:
          'MERV ratings: 1-4 (basic), 5-8 (standard), 9-12 (good), 13-16 (hospital-grade). MERV 13 is recommended for home comfort without restricting airflow.',
        humidity:
          'Ideal indoor humidity: 30-50%. Too low (<30%) causes static and dry skin. Too high (>60%) promotes mold and dust mites.',
        maintenance:
          'Annual tune-ups cost $100-200 but extend system life by 5+ years and improve efficiency by 10-15%.',
      }
      const lower = query.toLowerCase()
      for (const [key, value] of Object.entries(knowledgeBase)) {
        if (lower.includes(key)) return value
      }
      return 'No direct match in knowledge base. Summarize best-known practices from general HVAC principles.'
    },
  }),
}

/**
 * Safely extracts plain text from an AI SDK 6 UIMessage.
 * UIMessage uses `parts: [{type:'text', text:'...'}]`, NOT `content`.
 */
function getUIMessageText(msg: UIMessage | undefined): string {
  if (!msg?.parts || !Array.isArray(msg.parts)) return ''
  return msg.parts
    .filter((p: any): p is { type: 'text'; text: string } => p?.type === 'text')
    .map((p) => p.text)
    .join('')
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const messages: UIMessage[] = body.messages || []
    const conversationId: string | undefined = body.conversationId

    // Server-side auth — do NOT trust a userId coming from the client
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    // Build personalized context — ALL failures are non-fatal, chat still works.
    // Always include current date/time (Wichita/America-Chicago) so the model can answer
    // time-aware questions without needing a tool call.
    const nowChicago = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      dateStyle: 'full',
      timeStyle: 'short',
    }).format(new Date())
    const contextLines: string[] = [`Current local time (Wichita, KS): ${nowChicago}`]

    // User's AI preferences default — may be overridden from DB below
    let responseLength: 'brief' | 'balanced' | 'detailed' = 'balanced'
    let responseTone: 'friendly' | 'technical' | 'coach' | 'plain' = 'friendly'

    if (user) {
      try {
        const [{ data: userRow }, { data: comfort }, { data: specs }] =
          await Promise.all([
            supabase
              .from('users')
              .select('full_name, happy_number, tier, response_length, response_tone')
              .eq('id', user.id)
              .maybeSingle(),
            supabase
              .from('comfort_profiles')
              .select(
                'preferred_temp, preferred_humidity, health_flags, age_group, activity_level',
              )
              .eq('user_id', user.id)
              .maybeSingle(),
            supabase
              .from('system_specs')
              .select(
                'system_type, seer2, hspf2, afue, system_age, tonnage, cfm, static_pressure, filter_type',
              )
              .eq('user_id', user.id)
              .maybeSingle(),
          ])

        if (userRow) {
          const name = userRow.full_name || user.email?.split('@')[0] || 'Friend'
          // Use `isPaidTier` so a legacy `vip` row also maps to the "VIP"
          // system-prompt label (previously a `vip` user got tagged as
          // "Free Member" to the LLM, which suppressed VIP-only suggestions).
          const tierLabel = isPaidTier(userRow.tier) ? 'VIP' : 'Free Member'
          contextLines.push(`User: ${name} (${tierLabel})`)
          if (userRow.happy_number != null) {
            contextLines.push(
              `Happy Number (comfort score): ${userRow.happy_number}/100`,
            )
          }
          if (
            userRow.response_length === 'brief' ||
            userRow.response_length === 'balanced' ||
            userRow.response_length === 'detailed'
          ) {
            responseLength = userRow.response_length
          }
          if (
            userRow.response_tone === 'friendly' ||
            userRow.response_tone === 'technical' ||
            userRow.response_tone === 'coach' ||
            userRow.response_tone === 'plain'
          ) {
            responseTone = userRow.response_tone
          }
        }
        if (comfort) {
          if (comfort.preferred_temp != null || comfort.preferred_humidity != null) {
            contextLines.push(
              `Preferred comfort: ${comfort.preferred_temp ?? '?'}F, ${comfort.preferred_humidity ?? '?'}% RH`,
            )
          }
          if (comfort.age_group) {
            contextLines.push(`Household age group: ${comfort.age_group}`)
          }
          if (comfort.activity_level) {
            contextLines.push(`Activity level: ${comfort.activity_level}`)
          }
          if (
            Array.isArray(comfort.health_flags) &&
            comfort.health_flags.length > 0 &&
            !(comfort.health_flags.length === 1 && comfort.health_flags[0] === 'none')
          ) {
            contextLines.push(
              `Health considerations: ${comfort.health_flags.join(', ')}`,
            )
          }
        }
        if (specs) {
          const specParts: string[] = []
          if (specs.system_type) specParts.push(specs.system_type)
          if (specs.tonnage) specParts.push(`${specs.tonnage} ton`)
          if (specs.seer2) specParts.push(`SEER2 ${specs.seer2}`)
          if (specs.hspf2) specParts.push(`HSPF2 ${specs.hspf2}`)
          if (specs.afue) specParts.push(`AFUE ${specs.afue}%`)
          if (specs.system_age) specParts.push(`${specs.system_age} yrs old`)
          if (specParts.length) contextLines.push(`System: ${specParts.join(', ')}`)
          if (specs.cfm || specs.static_pressure) {
            contextLines.push(
              `Airflow: ${specs.cfm ?? '?'} CFM, static pressure ${specs.static_pressure ?? '?'} inWC`,
            )
          }
          if (specs.filter_type) contextLines.push(`Filter: ${specs.filter_type}`)
        }
      } catch (ctxErr) {
        console.error('[v0] chat context fetch failed (continuing):', ctxErr)
      }
    }

    const userContext = `\n\n[User Context]\n${contextLines.join('\n')}\n[End User Context]`

    // Translate user preferences into concrete instructions the model will follow.
    const lengthInstructions: Record<typeof responseLength, string> = {
      brief:
        'Response length: VERY SHORT. Aim for 1-3 sentences total. Never exceed 60 words unless listing required steps. No headers. No bullets unless asked.',
      balanced:
        'Response length: conversational paragraph or two. 50-150 words. Only use a short bulleted list when the user asks for steps or options.',
      detailed:
        'Response length: thorough. Walk through reasoning, give context, and suggest next steps. Use structure (short headers or bullets) when it helps.',
    }

    const toneInstructions: Record<typeof responseTone, string> = {
      friendly:
        'Tone: warm, conversational, like a helpful neighbor. Plain English. Avoid jargon unless the user uses it first. Use contractions.',
      technical:
        'Tone: precise and technical. Use proper HVAC terminology (SEER2, HSPF2, delta-T, static pressure, CFM, latent vs sensible load). Assume the user is knowledgeable. Include units.',
      coach:
        'Tone: motivating coach. Empower the homeowner to take small actions themselves first. Be direct and encouraging. Praise good habits.',
      plain:
        'Tone: "explain it to Mom." Zero jargon. Short, everyday words. If a technical term is unavoidable, define it in parentheses the first time. Prioritize clarity over precision.',
    }

    const personalitySuffix = `\n\n[Personalization]\n${lengthInstructions[responseLength]}\n${toneInstructions[responseTone]}\n[End Personalization]`

    // Persist the user's new message BEFORE streaming starts (fire-and-forget).
    // If persistence fails, chat still works — we just lose history for that turn.
    if (user && conversationId && messages.length > 0) {
      const newest = messages[messages.length - 1]
      if (newest?.role === 'user') {
        const text = getUIMessageText(newest)
        if (text) {
          persistChatMessage({
            conversationId,
            userId: user.id,
            role: 'user',
            content: text,
          }).catch((e) => console.error('[v0] persist user msg failed:', e))
        }
      }
    }

    // Resolve the base system prompt from content_blocks if an admin has
    // published one; otherwise use the hardcoded fallback. Never throws —
    // any failure just falls through to the fallback.
    let baseSystemPrompt = BASE_SYSTEM_PROMPT_FALLBACK
    try {
      const promptBlock = await getLiveContentBlock(
        'ai_snippet',
        'base_system_prompt',
      )
      const body =
        promptBlock && typeof promptBlock.payload.body === 'string'
          ? (promptBlock.payload.body as string).trim()
          : ''
      if (body.length > 0) baseSystemPrompt = body
    } catch (promptErr) {
      console.error(
        '[v0] content_blocks prompt fetch failed, using fallback:',
        promptErr,
      )
    }

    // openai/gpt-5-mini: fast, cost-efficient, and proven on this project's
    // AI Gateway routing. Do not switch to Gemini without explicit user approval.
    const result = streamText({
      model: 'openai/gpt-5-mini',
      system: baseSystemPrompt + personalitySuffix + userContext,
      messages: await convertToModelMessages(messages),
      tools: chatTools,
      stopWhen: stepCountIs(5),
      abortSignal: req.signal,
      onError: ({ error }) => {
        console.error('[v0] streamText onError:', error)
      },
    })

    return result.toUIMessageStreamResponse({
      originalMessages: messages,
      onFinish: async ({ messages: finalMessages }) => {
        // Save only the final assistant turn (the last message)
        if (!user || !conversationId) return
        try {
          const last = finalMessages[finalMessages.length - 1]
          if (last?.role !== 'assistant') return
          const text = getUIMessageText(last as UIMessage)
          if (!text) return
          await persistChatMessage({
            conversationId,
            userId: user.id,
            role: 'assistant',
            content: text,
          })
        } catch (finishErr) {
          console.error('[v0] onFinish persist failed:', finishErr)
        }
      },
    })
  } catch (error) {
    console.error('[v0] Chat API fatal error:', error)
    return new Response(
      JSON.stringify({
        error: 'Chat request failed',
        message:
          error instanceof Error ? error.message : 'Unknown error',
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    )
  }
}
