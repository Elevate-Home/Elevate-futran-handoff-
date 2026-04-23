/**
 * Phase 7C — Static quick-reference card for the tech console.
 *
 * Lifted from the sandbox's field-tech thresholds but retuned to the
 * EHA theme tokens and stripped of mock-data coupling. Numbers are
 * generic HVAC rules-of-thumb — not tied to any specific customer —
 * and intentionally conservative. A tech making a quick mental check
 * ("is 0.8 iwc high?") gets the answer without leaving the console.
 *
 * We render this as a read-only card in the right column of the
 * console. No state, no props — safe to server-render.
 */
import {
  Thermometer,
  Droplets,
  Gauge,
  Wind,
  Snowflake,
  Flame,
} from "lucide-react"

type Row = {
  icon: typeof Thermometer
  label: string
  value: string
  note: string
}

// Values chosen from common residential-HVAC field guides. These are
// conservative ranges, not code-of-practice numbers — the card's job
// is a memory-jog, not an authority. Techs should always verify
// against the equipment spec plate.
const ROWS: Row[] = [
  {
    icon: Thermometer,
    label: "Delta T (A/C)",
    value: "18–22 °F",
    note: "Supply to return split at steady-state cool",
  },
  {
    icon: Thermometer,
    label: "Supply temp (A/C)",
    value: "55–60 °F",
    note: "Typical registers; higher in humid pulldown",
  },
  {
    icon: Gauge,
    label: "Static pressure",
    value: "≤ 0.5 in. w.c.",
    note: "Total external; > 0.8 is a flag",
  },
  {
    icon: Snowflake,
    label: "Superheat (A/C, TXV)",
    value: "8–12 °F",
    note: "Fixed orifice varies with indoor WB",
  },
  {
    icon: Snowflake,
    label: "Subcooling",
    value: "10–15 °F",
    note: "Most R-410A condensers",
  },
  {
    icon: Droplets,
    label: "Indoor humidity",
    value: "30–60 %",
    note: "Target band for comfort; monitor dew point",
  },
  {
    icon: Flame,
    label: "Furnace rise",
    value: "Spec plate",
    note: "Stay inside the printed range; too low ices",
  },
  {
    icon: Wind,
    label: "CFM / ton",
    value: "350–400",
    note: "400 for cooling, 350 for dehumidification",
  },
]

export function TechQuickReferenceCard() {
  return (
    <aside
      aria-label="Quick reference"
      className="rounded-xl border border-border bg-card/60"
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Quick reference
        </h3>
        <span className="text-[10px] text-muted-foreground">HVAC rules of thumb</span>
      </div>
      <ul className="divide-y divide-border">
        {ROWS.map((r) => {
          const Icon = r.icon
          return (
            <li
              key={r.label}
              className="flex items-start gap-3 px-4 py-2.5"
            >
              <span className="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                <Icon size={12} aria-hidden="true" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    {r.label}
                  </span>
                  <span className="text-[11px] font-semibold tabular-nums text-primary">
                    {r.value}
                  </span>
                </div>
                <span className="text-[10px] leading-relaxed text-muted-foreground">
                  {r.note}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="border-t border-border px-4 py-2 text-[10px] leading-relaxed text-muted-foreground">
        Values are generic. Always verify against equipment spec plate and
        ambient / indoor conditions.
      </p>
    </aside>
  )
}
