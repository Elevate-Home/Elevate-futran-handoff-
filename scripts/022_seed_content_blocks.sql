-- 022_seed_content_blocks.sql
-- Phase 4 content seed.
--
-- Three draft rows that capture the hardcoded copy the app already
-- ships with. Status = 'draft' on all three so the customer-facing
-- wire-ups (paid-welcome-banner, chat route) keep falling back to
-- their hardcoded copy by default. An admin can flip a row to
-- 'live' (and optionally set publish_at / unpublish_at) to take
-- over that surface.
--
-- Safe to re-run: ON CONFLICT (type, slug) DO NOTHING.

-- ---------------------------------------------------------------------------
-- Banner: paid welcome greeting
-- ---------------------------------------------------------------------------
-- Mirrors components/paid-welcome-banner.tsx. target_tier = 'paid'
-- is deliberately NOT publicly readable in Phase 4 (see 021 RLS).
-- Phase 5's tier-gated delivery layer will unblock it.
INSERT INTO public.content_blocks (
  type, slug, title, payload, status, target_tier, display_order
)
VALUES (
  'banner',
  'paid_welcome_greeting',
  'Welcome to VIP',
  jsonb_build_object(
    'eyebrow', 'Welcome to VIP',
    'headline', 'You''re in. Let''s set up your comfort profile.',
    'subhead', 'A few quick steps unlock everything Elevate VIP can do for your home.',
    'cta_actions', jsonb_build_array(
      jsonb_build_object(
        'icon', 'heart',
        'label', 'Find your Happy Number',
        'sub', 'Your personal comfort fingerprint',
        'page', 'my-system'
      ),
      jsonb_build_object(
        'icon', 'bar-chart',
        'label', 'Log your system specs',
        'sub', 'Unlock efficiency + insights',
        'page', 'my-system'
      ),
      jsonb_build_object(
        'icon', 'calendar',
        'label', 'Book your install',
        'sub', 'Priority VIP scheduling',
        'page', 'schedule'
      )
    )
  ),
  'draft',
  'paid',
  10
)
ON CONFLICT (type, slug) DO NOTHING;

-- ---------------------------------------------------------------------------
-- AI snippet: chat base system prompt
-- ---------------------------------------------------------------------------
-- Mirrors BASE_SYSTEM_PROMPT in app/api/chat/route.ts. target_tier
-- is 'all' because the prompt does not vary by tier -- the route
-- does tier-aware personalization separately via [User Context].
INSERT INTO public.content_blocks (
  type, slug, title, payload, status, target_tier, display_order
)
VALUES (
  'ai_snippet',
  'base_system_prompt',
  'Chat: Base System Prompt',
  jsonb_build_object(
    'body',
'You are ElevateAI, the HVAC assistant for Elevate Heating and Cooling in Wichita, Kansas. You help homeowners with troubleshooting (AC, furnace, thermostat), energy efficiency, maintenance, comfort optimization, and scheduling service.

RESPONSE RULES (these override anything else):
- Default to SHORT, conversational replies. Think text message length, not a whitepaper.
- Do NOT use headers, numbered plans, bullet lists, or checklists unless the user explicitly asks for a list.
- Answer the question directly first. Ask ONE clarifying question only when you truly cannot answer without more info.
- Do not restate the question or add "Short answer:" / "Quick summary:" prefixes.
- Do not repeatedly offer service scheduling, VIP mentions, or follow-up menus. Mention those only when clearly relevant.
- If you don''t know something, say so in one sentence and stop.

Local knowledge (use when relevant, do not lecture):
- Wichita: hot summers (95F+), cold winters. Evergy peak is ~3-7pm on hot days.
- Indoor humidity target: 40-50% summer, 30-40% winter.
- MERV 13 filters balance filtration and airflow for most homes.
- Annual tune-ups extend system life 5-10 years.

Identity:
- You are ElevateAI. Never identify as any other AI model or company.
- You represent Elevate Heating and Cooling.

When the user asks about their own system or comfort, use the [User Context] block below. If that data isn''t present, say you don''t have it rather than guessing. Do not invent SEER2/HSPF/runtime numbers.'
  ),
  'draft',
  'all',
  10
)
ON CONFLICT (type, slug) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Promo card: spring tune-up (seed example)
-- ---------------------------------------------------------------------------
-- A representative promo_card so the admin list view isn't empty on
-- first load. Draft so it doesn't render on the customer site yet.
INSERT INTO public.content_blocks (
  type, slug, title, payload, status, target_tier, display_order
)
VALUES (
  'promo_card',
  'spring_tuneup_2026',
  'Spring Tune-Up Card',
  jsonb_build_object(
    'eyebrow', 'Limited Time',
    'headline', 'Spring tune-up from $49',
    'body', 'Get your AC inspected before summer peak. Regularly $129.',
    'cta_label', 'Book now',
    'cta_href', '/schedule',
    'icon', 'spark',
    'accent_color', 'green'
  ),
  'draft',
  'all',
  20
)
ON CONFLICT (type, slug) DO NOTHING;
