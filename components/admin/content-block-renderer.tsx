/**
 * <ContentBlockRenderer> — shared visual template for content_blocks
 * rows, used by both:
 *   * the admin detail drawer's Preview tab
 *   * customer-facing surfaces that want DB-driven copy (Phase 4
 *     wires paid-welcome-banner through this; Phase 5 will add more)
 *
 * The component intentionally renders *defensively*: if a payload
 * is missing an expected field it falls back to sensible empty
 * strings rather than crashing. This matches the "content is a
 * conversation, not a contract" spirit of a CMS -- admins should be
 * able to partially author a block and still see what it looks like.
 */

import {
  Sparkles,
  Heart,
  BarChart3,
  Calendar,
  ArrowRight,
  Quote,
} from "lucide-react"
import { cn } from "@/lib/utils"
import type {
  ContentBlockRow,
  BannerPayload,
  PromoCardPayload,
  FaqPayload,
  AiSnippetPayload,
  TestimonialPayload,
} from "@/lib/admin/content-types"

export function ContentBlockRenderer({
  row,
  className,
  onNavigate,
}: {
  row: Pick<ContentBlockRow, "type" | "payload">
  className?: string
  /** Optional callback for CTA actions that target in-app pages. */
  onNavigate?: (page: string) => void
}) {
  switch (row.type) {
    case "banner":
      return (
        <BannerRenderer
          payload={row.payload as BannerPayload}
          className={className}
          onNavigate={onNavigate}
        />
      )
    case "promo_card":
      return (
        <PromoCardRenderer
          payload={row.payload as PromoCardPayload}
          className={className}
        />
      )
    case "faq":
      return (
        <FaqRenderer
          payload={row.payload as FaqPayload}
          className={className}
        />
      )
    case "ai_snippet":
      return (
        <AiSnippetRenderer
          payload={row.payload as AiSnippetPayload}
          className={className}
        />
      )
    case "testimonial":
      return (
        <TestimonialRenderer
          payload={row.payload as TestimonialPayload}
          className={className}
        />
      )
    default:
      return null
  }
}

// ---------------------------------------------------------------------------
// Banner
// ---------------------------------------------------------------------------
function BannerRenderer({
  payload,
  className,
  onNavigate,
}: {
  payload: BannerPayload
  className?: string
  onNavigate?: (page: string) => void
}) {
  const eyebrow = payload.eyebrow ?? ""
  const headline = payload.headline ?? ""
  const subhead = payload.subhead ?? ""
  const ctas = payload.cta_actions ?? []

  return (
    <section
      role="region"
      aria-label={headline || "Banner"}
      className={cn(
        "relative overflow-hidden rounded-2xl border border-primary/30",
        "bg-gradient-to-br from-primary/10 via-card to-[var(--elevate-green)]/10",
        "p-5 sm:p-6",
        className,
      )}
    >
      <div
        aria-hidden
        className="absolute -top-20 -right-20 w-60 h-60 rounded-full bg-primary/20 blur-3xl pointer-events-none"
      />

      <div className="relative flex items-start gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
          <Sparkles size={18} className="text-primary" />
        </div>
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[11px] font-semibold tracking-wider text-primary uppercase mb-0.5">
              {eyebrow}
            </p>
          )}
          {headline && (
            <h2 className="text-lg sm:text-xl font-bold text-foreground leading-tight text-balance">
              {headline}
            </h2>
          )}
          {subhead && (
            <p className="text-sm text-muted-foreground mt-1 leading-relaxed text-pretty">
              {subhead}
            </p>
          )}
        </div>
      </div>

      {ctas.length > 0 && (
        <div className="relative grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {ctas.map((action, idx) => {
            const Icon = iconFor(action.icon)
            const Inner = (
              <>
                <div className="w-9 h-9 rounded-lg bg-secondary flex items-center justify-center shrink-0 group-hover:bg-primary/15 transition-colors">
                  <Icon size={16} className="text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-foreground leading-tight truncate">
                    {action.label ?? ""}
                  </div>
                  <div className="text-[11px] text-muted-foreground leading-tight truncate">
                    {action.sub ?? ""}
                  </div>
                </div>
                <ArrowRight
                  size={14}
                  className="text-muted-foreground group-hover:text-primary transition-colors shrink-0"
                />
              </>
            )
            const base =
              "group text-left rounded-xl border border-border/60 bg-background/60 backdrop-blur-sm px-4 py-3 transition-all hover:border-primary/40 hover:bg-background/90 flex items-center gap-3"
            if (onNavigate && action.page) {
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onNavigate(action.page!)}
                  className={base}
                >
                  {Inner}
                </button>
              )
            }
            return (
              <div key={idx} className={base}>
                {Inner}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

// ---------------------------------------------------------------------------
// Promo card
// ---------------------------------------------------------------------------
function PromoCardRenderer({
  payload,
  className,
}: {
  payload: PromoCardPayload
  className?: string
}) {
  const accent = payload.accent_color ?? "green"
  const accentClass =
    accent === "blue"
      ? "border-[var(--elevate-blue)]/40 bg-[var(--elevate-blue)]/5"
      : accent === "amber"
        ? "border-[var(--elevate-gold)]/40 bg-[var(--elevate-gold)]/5"
        : accent === "red"
          ? "border-destructive/40 bg-destructive/5"
          : accent === "neutral"
            ? "border-border/60 bg-background"
            : "border-[var(--elevate-green)]/40 bg-[var(--elevate-green)]/5"
  const Icon = iconFor(payload.icon)

  return (
    <article
      className={cn(
        "rounded-xl border p-4 flex items-start gap-3",
        accentClass,
        className,
      )}
    >
      <div className="w-10 h-10 rounded-lg bg-primary/15 flex items-center justify-center shrink-0">
        <Icon size={18} className="text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        {payload.eyebrow && (
          <p className="text-[10px] font-semibold tracking-wider text-primary uppercase mb-0.5">
            {payload.eyebrow}
          </p>
        )}
        {payload.headline && (
          <h3 className="font-bold text-foreground leading-tight text-balance">
            {payload.headline}
          </h3>
        )}
        {payload.body && (
          <p className="text-sm text-muted-foreground mt-1 leading-relaxed text-pretty">
            {payload.body}
          </p>
        )}
        {payload.cta_label && payload.cta_href && (
          <a
            href={payload.cta_href}
            className="inline-flex items-center gap-1 mt-2 text-xs font-semibold text-primary hover:underline"
          >
            {payload.cta_label} <ArrowRight size={12} />
          </a>
        )}
      </div>
    </article>
  )
}

// ---------------------------------------------------------------------------
// FAQ
// ---------------------------------------------------------------------------
function FaqRenderer({
  payload,
  className,
}: {
  payload: FaqPayload
  className?: string
}) {
  return (
    <details
      className={cn(
        "group rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm",
        className,
      )}
    >
      <summary className="cursor-pointer list-none px-4 py-3 flex items-center justify-between gap-3">
        <span className="font-semibold text-foreground">
          {payload.question ?? "(question)"}
        </span>
        <ArrowRight
          size={14}
          className="text-muted-foreground transition-transform group-open:rotate-90"
        />
      </summary>
      <div className="px-4 pb-4 text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
        {payload.answer ?? ""}
      </div>
    </details>
  )
}

// ---------------------------------------------------------------------------
// AI snippet
// ---------------------------------------------------------------------------
function AiSnippetRenderer({
  payload,
  className,
}: {
  payload: AiSnippetPayload
  className?: string
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border/60 bg-background/70 p-4",
        className,
      )}
    >
      <div className="flex items-center gap-2 mb-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          AI snippet
        </span>
        {payload.role && (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded border border-border/60 text-[10px] font-mono text-muted-foreground">
            {payload.role}
          </span>
        )}
      </div>
      <pre className="text-xs font-mono text-foreground whitespace-pre-wrap leading-relaxed">
        {payload.body ?? ""}
      </pre>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Testimonial
// ---------------------------------------------------------------------------
function TestimonialRenderer({
  payload,
  className,
}: {
  payload: TestimonialPayload
  className?: string
}) {
  return (
    <figure
      className={cn(
        "rounded-xl border border-border/60 bg-card/40 backdrop-blur-sm p-4",
        className,
      )}
    >
      <Quote size={16} className="text-primary mb-2" aria-hidden="true" />
      <blockquote className="text-sm text-foreground leading-relaxed italic">
        {payload.quote ?? ""}
      </blockquote>
      <figcaption className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
        {payload.author && (
          <span className="font-semibold text-foreground">
            {payload.author}
          </span>
        )}
        {payload.author_role && <span>— {payload.author_role}</span>}
      </figcaption>
    </figure>
  )
}

// ---------------------------------------------------------------------------
// Icon helper
// ---------------------------------------------------------------------------
function iconFor(key: string | undefined) {
  switch (key) {
    case "heart":
      return Heart
    case "bar-chart":
      return BarChart3
    case "calendar":
      return Calendar
    case "spark":
    case "sparkles":
      return Sparkles
    default:
      return Sparkles
  }
}
