"use client"

import { useMemo, useState } from "react"
import { cn } from "@/lib/utils"
import { useUserProfile } from "@/lib/user-profile-context"
import {
  PiggyBank,
  DollarSign,
  Leaf,
  Zap,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Shield,
  BookOpen,
  MessageCircle,
} from "lucide-react"

type RebateCategory = "utility" | "federal"

interface Rebate {
  id: string
  title: string
  provider: string
  amount: string
  description: string
  eligibility: string
  /** Primary "Apply Now" destination — the program's own page. */
  link: string
  /** Optional secondary link (IRS form, official guide, etc.) */
  secondaryLink?: { label: string; url: string }
  category: RebateCategory
  /** Only count toward "Total Potential" when this is true — numeric upper
   *  bound of the incentive. Percentage-based credits (like the 30% clean
   *  energy credit) don't have a fixed cap so we exclude them from the sum. */
  potentialValue?: number
}

const rebates: Rebate[] = [
  // Endphase-final Task 3 note: the old `/smart-energy/save-money-and-energy/`
  // Evergy path and the `/save-money-energy/ways-to-save/rebates` KGS path
  // both 404 in 2026 — the providers restructured their sites. The links
  // below point at the current program hubs (verified live). The federal
  // credit links are ENERGY STAR program pages, which are still live even
  // as the underlying 25C/25D credits begin their OBBBA phase-out.
  // Evergy note: FastTrack HVAC PAYS is a Missouri-only pilot. Kansas
  // residential customers get the equivalent savings through KEEIA
  // (Kansas Energy Efficiency Investment Act) programs. The links
  // below point at the consumer-facing Kansas pages listed on the
  // Kansas Energy Efficiency Programs landing hub.
  {
    id: "r1",
    title: "Heating & Cooling Rebate",
    provider: "Evergy (Kansas)",
    amount: "Varies",
    description:
      "Kansas-resident rebate for high-efficiency HVAC upgrades (central AC, heat pumps, furnaces) through Evergy's KEEIA heating and cooling discount program.",
    eligibility:
      "Active Evergy residential electric service in Kansas. Equipment must be installed by an Evergy-authorized trade ally and submitted through the residential rebate intake.",
    link: "https://www.evergy.com/ways-to-save/discounts-link/heating-and-cooling",
    category: "utility",
  },
  {
    id: "r2",
    title: "Smart Thermostat Program",
    provider: "Evergy (Kansas)",
    amount: "Up to $145/yr savings",
    description:
      "Get a free or discounted Wi-Fi smart thermostat when you enroll in Evergy's Kansas Thermostat Program. Evergy estimates participants save up to $145 a year on energy costs.",
    eligibility:
      "Active Evergy residential service in Kansas with central HVAC and Wi-Fi connectivity at the thermostat.",
    link: "https://www.evergy.com/ways-to-save/discounts-link/thermostats",
    category: "utility",
    potentialValue: 145,
  },
  {
    id: "r3",
    title: "Home Rebates Program",
    provider: "Kansas (DOE-funded)",
    amount: "Up to $8,000",
    description:
      "Kansas Home Efficiency Rebate and Home Electrification & Appliance Rebate programs fund efficiency upgrades and heat-pump / appliance electrification for residential homes. Funds are income-tiered.",
    eligibility:
      "Kansas homeowners and qualifying renters. Amounts depend on household income and the specific measures installed; program-certified contractors required.",
    link: "https://kshomerebates.gov",
    category: "utility",
    potentialValue: 8000,
  },
  {
    id: "r4",
    title: "Energy Efficient Home Improvement Credit",
    provider: "Federal (IRA § 25C)",
    amount: "Up to $2,000",
    description:
      "Federal tax credit covering 30% of the cost of qualifying heat pumps and heat pump water heaters, up to $2,000 per year. Additional $1,200 annual cap applies to insulation, windows, doors, and energy audits.",
    eligibility:
      "US homeowners installing ENERGY STAR Most Efficient equipment in their primary residence. Claim on IRS Form 5695 the year of install.",
    link: "https://www.energystar.gov/about/federal-tax-credits",
    secondaryLink: {
      label: "IRS Form 5695",
      url: "https://www.irs.gov/forms-pubs/about-form-5695",
    },
    category: "federal",
    potentialValue: 2000,
  },
  {
    id: "r5",
    title: "Residential Clean Energy Credit",
    provider: "Federal (IRA § 25D)",
    amount: "30% of cost",
    description:
      "Federal tax credit covering 30% of the installed cost of qualifying geothermal heat pumps, solar, and battery storage. Phase-down begins after 2025 under OBBBA — verify eligibility for your install year.",
    eligibility:
      "Primary residence in the United States. Claim on IRS Form 5695 for the tax year the property is placed in service.",
    link: "https://www.irs.gov/credits-deductions/residential-clean-energy-credit",
    secondaryLink: {
      label: "IRS Form 5695",
      url: "https://www.irs.gov/forms-pubs/about-form-5695",
    },
    category: "federal",
  },
  {
    id: "r6",
    title: "Insulation & Air Sealing Credit",
    provider: "Federal (IRA § 25C)",
    amount: "Up to $1,200",
    description:
      "30% tax credit toward insulation, weatherstripping, and air sealing improvements — part of the $1,200 annual envelope cap under 25C.",
    eligibility:
      "US homeowners upgrading a primary residence. Materials must meet IECC prescriptive requirements for your climate zone.",
    link: "https://www.energystar.gov/about/federal-tax-credits/insulation",
    secondaryLink: {
      label: "IRS Form 5695",
      url: "https://www.irs.gov/forms-pubs/about-form-5695",
    },
    category: "federal",
    potentialValue: 1200,
  },
]

function openExternal(url: string) {
  if (typeof window === "undefined") return
  window.open(url, "_blank", "noopener,noreferrer")
}

/**
 * Props the host (ElevateApp) passes so this page can route the "Ask
 * Elevate AI" CTA into the actual Ask-a-Tech tab instead of showing a
 * dead-end card. `onNavigate` is optional so the component can still be
 * rendered standalone (e.g. from tests) without crashing — the CTA just
 * degrades to hidden when no handler is supplied.
 */
interface SavingsVaultPageProps {
  onNavigate?: (page: string) => void
}

export function SavingsVaultPage({ onNavigate }: SavingsVaultPageProps = {}) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [filter, setFilter] = useState<"all" | "utility" | "federal">("all")
  const { systemSpecs } = useUserProfile()

  const filtered = useMemo(
    () => (filter === "all" ? rebates : rebates.filter((r) => r.category === filter)),
    [filter],
  )

  // Real counts driven by the data, not fabricated numbers.
  const utilityCount = rebates.filter((r) => r.category === "utility").length
  const federalCount = rebates.filter((r) => r.category === "federal").length
  const totalPotentialNumeric = rebates.reduce(
    (sum, r) => sum + (r.potentialValue ?? 0),
    0,
  )
  // The "+" signals that percentage-capped credits (like 30% of geothermal
  // cost) could add much more on top depending on your project.
  const totalPotentialLabel = `$${totalPotentialNumeric.toLocaleString()}+`

  // Build a personalized, honest banner using the user's ACTUAL system data.
  // We only assert things we can verify from their profile. No fake telemetry.
  const banner = useMemo(() => buildAnalysisBanner(systemSpecs), [systemSpecs])

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-elevate-green/10 flex items-center justify-center">
          <PiggyBank size={18} className="text-elevate-green" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-foreground">Savings Vault</h2>
          <p className="text-xs text-muted-foreground">
            Real rebates, tax credits, and incentives you may qualify for
          </p>
        </div>
      </div>

      {/* Personalized analysis banner — uses the user's real profile, not fake telemetry */}
      <div
        className="rounded-2xl border border-primary/30 bg-card/60 backdrop-blur-md p-6"
        style={{ boxShadow: "0 0 30px rgba(247,189,56,0.08)" }}
      >
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
            <Sparkles size={22} className="text-primary" />
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-semibold text-foreground mb-1">
              {banner.heading}
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed mb-3">
              {banner.body}
            </p>
            <p className="text-[10px] text-muted-foreground/80 italic mb-3">
              Estimates are first-year incentives only. Actual utility savings depend
              on your usage, equipment selection, and installation.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => openExternal("https://www.energystar.gov/about/federal-tax-credits")}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                Browse ENERGY STAR Credits <ArrowRight size={12} />
              </button>
              <button
                onClick={() => openExternal("https://www.dsireusa.org/")}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border text-foreground text-xs font-medium hover:bg-secondary transition-colors"
              >
                DSIRE State Database <ExternalLink size={12} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Row — Total / Utility count / Federal count */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5 text-center">
          <DollarSign size={20} className="mx-auto text-elevate-green mb-2" />
          <p className="text-2xl font-bold text-foreground">{totalPotentialLabel}</p>
          <p className="text-[10px] text-muted-foreground uppercase tracking-wider mt-1">
            Total Potential
          </p>
        </div>
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5 text-center">
          <Zap size={20} className="mx-auto text-elevate-green mb-2" />
          <p className="text-2xl font-bold text-foreground">{utilityCount}</p>
          <p className="text-[10px] text-muted-foreground uppercase tracking-wider mt-1">
            Utility Rebates
          </p>
        </div>
        <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5 text-center">
          <Shield size={20} className="mx-auto text-elevate-blue mb-2" />
          <p className="text-2xl font-bold text-foreground">{federalCount}</p>
          <p className="text-[10px] text-muted-foreground uppercase tracking-wider mt-1">
            Federal Credits
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2">
        {[
          { id: "all" as const, label: "All Programs" },
          { id: "utility" as const, label: "Utility Rebates" },
          { id: "federal" as const, label: "Federal Credits" },
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              "px-4 py-2 rounded-xl text-sm font-medium transition-all",
              filter === f.id
                ? "bg-card border border-border shadow-sm text-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-secondary",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Rebate Cards */}
      <div className="flex flex-col gap-3">
        {filtered.map((rebate) => {
          const isExpanded = expandedId === rebate.id
          return (
            <div
              key={rebate.id}
              className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md overflow-hidden transition-all"
            >
              <button
                onClick={() => setExpandedId(isExpanded ? null : rebate.id)}
                className="w-full flex items-center gap-4 p-5 text-left hover:bg-secondary/30 transition-colors"
                aria-expanded={isExpanded}
              >
                <div
                  className={cn(
                    "w-11 h-11 rounded-xl flex items-center justify-center shrink-0",
                    rebate.category === "federal"
                      ? "bg-elevate-blue/10"
                      : "bg-elevate-green/10",
                  )}
                >
                  {rebate.category === "federal" ? (
                    <Leaf size={20} className="text-elevate-blue" />
                  ) : (
                    <Zap size={20} className="text-elevate-green" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground">{rebate.title}</p>
                  <p className="text-xs text-muted-foreground">{rebate.provider}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-lg font-bold text-primary">{rebate.amount}</span>
                  {isExpanded ? (
                    <ChevronUp size={16} className="text-muted-foreground" />
                  ) : (
                    <ChevronDown size={16} className="text-muted-foreground" />
                  )}
                </div>
              </button>

              {isExpanded && (
                <div className="px-5 pb-5 pt-0 border-t border-border/40">
                  <div className="py-4 flex flex-col gap-3">
                    <p className="text-sm text-foreground leading-relaxed">
                      {rebate.description}
                    </p>
                    <div className="flex items-start gap-2">
                      <CheckCircle2
                        size={14}
                        className="text-elevate-green mt-0.5 shrink-0"
                      />
                      <p className="text-xs text-muted-foreground">
                        {rebate.eligibility}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => openExternal(rebate.link)}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity"
                      >
                        Apply Now <ExternalLink size={12} />
                      </button>
                      {rebate.secondaryLink && (
                        <button
                          onClick={() => openExternal(rebate.secondaryLink!.url)}
                          className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border text-foreground text-xs font-medium hover:bg-secondary transition-colors"
                        >
                          <BookOpen size={12} />
                          {rebate.secondaryLink.label}
                        </button>
                      )}
                      {/* "Save for Later" was removed per the Endphase 4 dead-
                          UI audit: we had no `saved_rebates` table, no
                          server action, and no list view for saved items,
                          so the button did nothing on click. Reintroduce it
                          only when the backing table + list surface both
                          ship together. */}
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Opens on the provider&apos;s official site. Elevate doesn&apos;t process rebates directly.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Bottom CTA — previously a decorative card with no action. The
          copy invited the user to "Ask Elevate AI" but the card didn't
          actually navigate anywhere. Now it routes into the existing
          Ask-a-Tech page with a prefilled starter prompt the user can
          send or edit. The button renders only when `onNavigate` is
          supplied (ElevateApp passes it; ad-hoc hosts may omit it). */}
      <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-5 flex items-center gap-4">
        <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
          <Sparkles size={20} className="text-primary" />
        </div>
        <div className="flex-1">
          <p className="text-sm font-medium text-foreground">{"Don't see a program?"}</p>
          <p className="text-xs text-muted-foreground">
            Ask Elevate AI to search DSIRE and local utilities for additional rebates in
            your area.
          </p>
        </div>
        {onNavigate && (
          <button
            onClick={() => {
              // Prefill the Ask-a-Tech composer with a rebate-search prompt
              // via sessionStorage. AskATechPage reads this key on mount
              // and drops it into the input box, so the user lands on a
              // fully-loaded question they can send with one tap.
              try {
                sessionStorage.setItem(
                  "elevate-ask-a-tech-prefill",
                  "Can you search DSIRE and my local utilities for additional HVAC rebates or energy-efficiency incentives I might qualify for?",
                )
              } catch {
                // sessionStorage unavailable (private mode, etc.) — the
                // navigate still succeeds and Ask-a-Tech just opens blank.
              }
              onNavigate("ask-a-tech")
            }}
            className="shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity"
          >
            <MessageCircle size={12} />
            Ask Elevate AI
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * Build the "AI Savings Analysis" banner from the user's REAL system profile.
 * Never cites telemetry we can't actually read. The copy adapts to:
 *   - whether the user has filled in their system_type yet
 *   - their current SEER2 rating (if provided)
 *   - whether their equipment is old enough that upgrade incentives stack
 */
function buildAnalysisBanner(
  systemSpecs: ReturnType<typeof useUserProfile>["systemSpecs"],
): { heading: string; body: string } {
  const { systemType, seer2Rating, afueRating, systemAge } = systemSpecs

  if (!systemType) {
    return {
      heading: "Tell us about your system for a tailored analysis",
      body:
        "Pick your system type in My System and enter your SEER2 / AFUE nameplate numbers. We'll then show you which of the rebates below you're actually eligible for and estimate how they stack.",
    }
  }

  // Banner phrasing mirrors the rebates list in this file — when the
  // rebates array is updated (as in Endphase-final Task 3), this list
  // must be updated too or the analysis will cite programs the cards
  // no longer show.
  const stacks = [
    "Evergy's Kansas Heating & Cooling rebate (KEEIA)",
    "the Federal Energy Efficient Home Improvement Credit (up to $2,000)",
  ]

  // Kansas homeowners can also stack the state's DOE-funded Home
  // Rebates Program on efficiency + electrification upgrades.
  if (systemType === "ac" || systemType === "dual-fuel" || systemType === "furnace") {
    stacks.push("Kansas Home Rebates (up to $8,000, income-tiered)")
  }

  const ageNote =
    typeof systemAge === "number" && systemAge >= 12
      ? ` Your system is ${systemAge} years old, so you're already inside the typical replacement window — the incentive math is at its best right now.`
      : ""

  if (systemType === "ac") {
    const seerNote =
      typeof seer2Rating === "number"
        ? ` Your ${seer2Rating} SEER2 is ${seer2Rating >= 16 ? "already above the federal minimum" : "below today's 15.2 SEER2 federal minimum for Kansas"} — ${seer2Rating >= 18 ? "upgrading is optional but could still unlock incentives" : "an upgrade to a 16+ SEER2 unit would stack"}`
        : " A 16+ SEER2 upgrade would stack"
    return {
      heading: "Your gas furnace + AC is the most rebate-friendly setup in Kansas",
      body: `${seerNote} ${stacks.join(", ")}.${ageNote}`,
    }
  }

  if (systemType === "heat-pump" || systemType === "mini-split") {
    return {
      heading: "Heat pumps unlock the biggest federal credit",
      body: `All-electric heat pumps qualify for the full IRA § 25C credit (up to $2,000) plus Evergy's Kansas KEEIA Heating & Cooling rebate when upgrading. The geothermal variant claims 30% of installed cost under § 25D.${ageNote}`,
    }
  }

  if (systemType === "dual-fuel") {
    return {
      heading: "Dual fuel systems can stack both fuel-side rebates",
      body: `Because you have both a heat pump and a gas furnace, you may be eligible for ${stacks.join(", ")} when either side is replaced with a high-efficiency unit.${ageNote}`,
    }
  }

  if (systemType === "furnace") {
    const afueNote =
      typeof afueRating === "number" && afueRating < 95
        ? ` Your ${afueRating}% AFUE is below the 95% threshold most Kansas efficiency programs require — replacing with a 95%+ AFUE unit is what unlocks the biggest stack.`
        : ""
    return {
      heading: "Furnace-only homes stack state efficiency rebates + IRA credits",
      body: `A 95%+ AFUE replacement can tap the Kansas Home Rebates Program (up to $8,000, income-tiered) plus the IRA § 25C envelope credit (up to $1,200/yr for insulation & air sealing that pairs with furnace work).${afueNote}${ageNote}`,
    }
  }

  return {
    heading: "Programs worth reviewing",
    body:
      "Below are utility rebates and federal tax credits available in Kansas. Tap any card to see eligibility details and apply on the provider's official site.",
  }
}
