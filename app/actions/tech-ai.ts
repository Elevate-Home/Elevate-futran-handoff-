"use server"

/**
 * Phase 7.5 — AI assist server actions for the /tech surfaces.
 *
 * Two actions live here:
 *   1. summarizeTechJobNote — cleans up raw dictation/fragmented
 *      field notes into a professional, customer-visible note
 *      suitable for pushing to the HCP job record.
 *   2. suggestTechJobDiagnostics — (task 5) returns a terse list
 *      of "things to check" for the tech, driven only by the
 *      job_type + description fields already on the mirror.
 *
 * Model policy (per plan 7.5 decision): AI SDK 6 via the Vercel AI
 * Gateway, using anthropic/claude-opus-4.6. Zero-config provider —
 * no env var is required because Anthropic is zero-config in the
 * Gateway, which matches the project-wide AI policy.
 *
 * PHI guardrails (hard rules):
 *   - The prompt NEVER includes health_profile data. Actions here
 *     accept only the raw note text; callers MUST NOT pre-splice
 *     health conditions, sensitivities, or template labels.
 *   - The system prompt explicitly forbids the model from inferring
 *     or speculating about health conditions, even when the input
 *     note references one (e.g. "asthmatic child"). If an input
 *     already contains such a reference the model must echo it
 *     verbatim but never expand on it.
 *   - The system prompt explicitly forbids diagnosing, prescribing,
 *     or making medical recommendations — these are HVAC notes.
 *   - Every call audits to customer_note with a dedicated verb so
 *     admins see AI usage under the existing feed.
 *
 * Output constraints:
 *   - Summaries are capped at 4000 chars to match MAX_NOTE_LEN in
 *     the notes panel.
 *   - Tech can review + edit before pushing; server returns text,
 *     it does NOT auto-enqueue to HCP. The existing pushTechJobNote
 *     path is the only way notes reach HCP.
 */

import { generateText } from "ai"
import { writeAdminAudit } from "@/lib/admin/audit"
import { withSection } from "@/lib/admin/with-section"
import { type AdminActionResult } from "@/lib/admin/with-admin"

// Model string for the Vercel AI Gateway. Kept as a module-level
// const so a future migration to a different default (gpt-5-mini,
// grok, etc.) is a single-line change.
const SUMMARIZE_MODEL = "anthropic/claude-opus-4.6"
const DIAGNOSTICS_MODEL = "anthropic/claude-opus-4.6"

// Hard caps. We reject inputs and trim outputs at these bounds.
// 4000 matches MAX_NOTE_LEN in TechJobNotesPanel; 200 is a floor
// below which "summarize" is a no-op.
const MAX_INPUT_LEN = 4000
const MIN_INPUT_LEN = 20
const MAX_OUTPUT_LEN = 4000

/**
 * Clean up a raw field note into a customer-visible summary.
 *
 * This is a deterministic transform from the tech's perspective:
 *   - Input is the current note textarea value (may include voice
 *     dictation artifacts, fragmented sentences, repeated words).
 *   - Output is a professionally-written note the tech can review
 *     before pushing to HCP.
 *
 * The action does NOT push to HCP on its own. The tech still has
 * to click "Push note to HCP" which routes through the existing
 * pushTechJobNote writeback — meaning AI-cleaned notes go through
 * the same audit + retry machinery as hand-typed ones.
 */
export async function summarizeTechJobNote(input: {
  preorderId: string
  hcpJobId: string
  text: string
}): Promise<
  AdminActionResult<{ summary: string; charactersSaved: number }>
> {
  return withSection("tech", "edit", async ({ admin, userId }) => {
    const rawText = (input.text ?? "").trim()

    if (rawText.length < MIN_INPUT_LEN) {
      throw new Error(
        `Need at least ${MIN_INPUT_LEN} characters of content to summarize.`,
      )
    }
    if (rawText.length > MAX_INPUT_LEN) {
      // The textarea itself caps at MAX_INPUT_LEN, so this is a
      // defensive check against tampered clients.
      throw new Error(
        `Note too long (${rawText.length} chars; max ${MAX_INPUT_LEN}).`,
      )
    }

    // Defensive existence check — if the preorder isn't paid we
    // shouldn't be running AI on notes for it. Belt-and-suspenders
    // against a stale client session.
    const preRes = await admin
      .from("preorders")
      .select("id")
      .eq("id", input.preorderId)
      .eq("status", "paid")
      .maybeSingle()
    if (preRes.error) throw new Error(preRes.error.message)
    if (!preRes.data) throw new Error("Preorder not found or not paid")

    // Same for the job: must exist and must belong to this preorder's
    // hcp_customer_id. We don't trust the client's hcpJobId.
    const jobCheckRes = await admin
      .from("hcp_jobs")
      .select("hcp_id, hcp_customer_id")
      .eq("hcp_id", input.hcpJobId)
      .maybeSingle()
    if (jobCheckRes.error) throw new Error(jobCheckRes.error.message)
    if (!jobCheckRes.data) throw new Error("Job not found")

    // Also make sure the job maps to this preorder's customer. This
    // mirrors the check in uploadTechJobDocument / pushTechJobNote.
    const linkageRes = await admin
      .from("preorders")
      .select("hcp_customer_id")
      .eq("id", input.preorderId)
      .maybeSingle()
    if (linkageRes.error) throw new Error(linkageRes.error.message)
    if (
      !linkageRes.data ||
      linkageRes.data.hcp_customer_id !== jobCheckRes.data.hcp_customer_id
    ) {
      throw new Error("Preorder and job belong to different customers")
    }

    // -----------------------------------------------------------------
    // The prompt. System prompt is the entire guardrail surface; user
    // content is strictly the raw note text.
    // -----------------------------------------------------------------
    const systemPrompt = [
      "You are a helpful writing assistant for HVAC field technicians at",
      "Elevate Home Air. Your ONLY job is to rewrite a tech's raw,",
      "potentially-dictated service note into a clean, professional",
      "paragraph suitable for customer-visible HCP invoice records.",
      "",
      "Strict rules — violating any of these is a safety issue:",
      "",
      "1. DO NOT diagnose, prescribe, or make medical claims. These are",
      "   HVAC service notes, not medical advice. If the tech's note",
      "   mentions a customer health condition, echo it verbatim; never",
      "   expand, speculate, or suggest treatment.",
      "2. DO NOT invent facts. If the tech didn't say it, don't write it.",
      "   No inferring brand names, model numbers, measurements, dates,",
      "   or customer details. Preserve all numbers exactly.",
      "3. DO NOT mention indoor air quality conditions, allergens, or",
      "   respiratory sensitivities unless the tech's note already does.",
      "4. Write in third person, past/present tense, concise paragraphs.",
      "   Trade-professional tone. No greetings, no sign-offs, no emoji.",
      "5. Keep the summary SHORTER than the input when possible. If the",
      "   input is already clean and concise, return it with minimal",
      "   changes.",
      "6. Preserve HVAC-specific jargon (MERV, delta-T, static pressure,",
      "   subcooling, superheat, CFM, etc.) — do not over-simplify.",
      "7. Output ONLY the rewritten note. No preamble, no commentary, no",
      "   meta-text like 'Here is the cleaned-up note:'.",
      "",
      `Hard limit: keep output under ${MAX_OUTPUT_LEN} characters.`,
    ].join("\n")

    let rawOutput: string
    try {
      const { text } = await generateText({
        model: SUMMARIZE_MODEL,
        system: systemPrompt,
        prompt: rawText,
        // Low temperature for stability. This is a rewriting task;
        // we don't want creative flourishes.
        temperature: 0.2,
        maxOutputTokens: 1500,
      })
      rawOutput = text
    } catch (err) {
      // Surface a user-legible error — the raw SDK message can be
      // noisy (rate limits, gateway timeouts, etc.).
      const msg = err instanceof Error ? err.message : "AI request failed"
      throw new Error(`Couldn't reach the AI service: ${msg}`)
    }

    const summary = rawOutput.trim().slice(0, MAX_OUTPUT_LEN)

    if (summary.length < 10) {
      // Model returned nothing useful; fail loudly rather than
      // clobbering the tech's note with a blank.
      throw new Error(
        "AI returned an empty summary. Please push your original note.",
      )
    }

    // Audit under the existing customer_note entity with a dedicated
    // verb so the feed shows AI usage without inventing a new entity.
    await writeAdminAudit(admin, {
      actorUserId: userId,
      entityType: "customer_note",
      entityId: input.preorderId,
      action: "tech_ai_summarize_note",
      changes: {
        hcp_job_id: input.hcpJobId,
        input_length: rawText.length,
        output_length: summary.length,
        characters_saved: Math.max(0, rawText.length - summary.length),
        model: SUMMARIZE_MODEL,
      },
    })

    return {
      summary,
      charactersSaved: Math.max(0, rawText.length - summary.length),
    }
  })
}

/**
 * Return a short list of "things to check" for a given HCP job,
 * based ONLY on the job's type + description strings the mirror
 * already has. Deliberately NOT health-aware — see PHI guardrails
 * at the top of this file.
 *
 * Called from the tech job detail page. The card that renders the
 * output explicitly frames it as "suggested starting points" so
 * the tech retains final judgment.
 */
export async function suggestTechJobDiagnostics(input: {
  hcpJobId: string
}): Promise<
  AdminActionResult<{ items: Array<{ title: string; rationale: string }> }>
> {
  return withSection("tech", "view", async ({ admin, userId }) => {
    // Pull only the fields we're willing to ship to the model.
    // Intentionally NOT pulling notes / health_profile / customer
    // name — the model gets a narrow, anonymized view.
    const jobRes = await admin
      .from("hcp_jobs")
      .select("hcp_id, job_type, description, work_status")
      .eq("hcp_id", input.hcpJobId)
      .maybeSingle()
    if (jobRes.error) throw new Error(jobRes.error.message)
    if (!jobRes.data) throw new Error("Job not found")

    const job = jobRes.data as {
      hcp_id: string
      job_type: string | null
      description: string | null
      work_status: string | null
    }

    // Compose an anonymized brief. No names, no addresses, no health
    // data. Just the problem statement.
    const brief = [
      job.job_type ? `Job type: ${job.job_type}` : null,
      job.description ? `Description: ${job.description}` : null,
      job.work_status ? `Current status: ${job.work_status}` : null,
    ]
      .filter(Boolean)
      .join("\n")

    if (brief.trim().length < 10) {
      // Nothing to reason about. Return an empty list — the UI
      // renders a "not enough info" empty state.
      return { items: [] }
    }

    const systemPrompt = [
      "You are an HVAC diagnostic assistant helping a field technician",
      "prepare for a job visit. Given ONLY a brief job description, you",
      "produce a short list of things the tech should verify or check",
      "at the site. Output must be useful for a trained tech — not a",
      "homeowner — and must be anchored in standard HVAC practice.",
      "",
      "Strict rules:",
      "1. DO NOT diagnose. You are suggesting checks, not conclusions.",
      "2. DO NOT fabricate brand-specific service steps. Stay generic.",
      "3. DO NOT reference health conditions, allergens, or medical",
      "   advice. Mention comfort / humidity / filtration only when the",
      "   description explicitly raises them.",
      "4. Keep each item short: a 2-5 word title + a one-sentence rationale.",
      "5. Return between 3 and 6 items. Fewer is better than filler.",
      "6. Output valid JSON ONLY, with the shape:",
      '   {"items":[{"title":"...","rationale":"..."}]}',
      "   No markdown fences, no prose. JSON only.",
    ].join("\n")

    let rawOutput: string
    try {
      const { text } = await generateText({
        model: DIAGNOSTICS_MODEL,
        system: systemPrompt,
        prompt: brief,
        temperature: 0.3,
        maxOutputTokens: 800,
      })
      rawOutput = text
    } catch (err) {
      const msg = err instanceof Error ? err.message : "AI request failed"
      throw new Error(`Couldn't reach the AI service: ${msg}`)
    }

    // Parse defensively — sometimes models wrap JSON in prose even
    // when told not to. Strip ```json``` fences and grab the first
    // balanced object.
    const cleaned = rawOutput
      .replace(/```(?:json)?/gi, "")
      .replace(/```/g, "")
      .trim()
    const firstBrace = cleaned.indexOf("{")
    const lastBrace = cleaned.lastIndexOf("}")
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
      throw new Error("AI returned an unparseable response.")
    }
    const jsonStr = cleaned.slice(firstBrace, lastBrace + 1)

    let parsed: unknown
    try {
      parsed = JSON.parse(jsonStr)
    } catch {
      throw new Error("AI returned malformed JSON.")
    }

    const items: Array<{ title: string; rationale: string }> = []
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "items" in parsed &&
      Array.isArray((parsed as { items: unknown }).items)
    ) {
      for (const raw of (parsed as { items: unknown[] }).items) {
        if (
          typeof raw === "object" &&
          raw !== null &&
          "title" in raw &&
          "rationale" in raw &&
          typeof (raw as { title: unknown }).title === "string" &&
          typeof (raw as { rationale: unknown }).rationale === "string"
        ) {
          const title = (raw as { title: string }).title.trim().slice(0, 80)
          const rationale = (raw as { rationale: string }).rationale
            .trim()
            .slice(0, 240)
          if (title.length > 0 && rationale.length > 0) {
            items.push({ title, rationale })
          }
        }
        if (items.length >= 6) break
      }
    }

    // Audit under a dedicated verb. Entity is the hcp_job so admins
    // can filter AI usage by job.
    await writeAdminAudit(admin, {
      actorUserId: userId,
      entityType: "hcp_job",
      entityId: job.hcp_id,
      action: "tech_ai_suggest_diagnostics",
      changes: {
        suggestion_count: items.length,
        input_length: brief.length,
        model: DIAGNOSTICS_MODEL,
      },
    })

    return { items }
  })
}
