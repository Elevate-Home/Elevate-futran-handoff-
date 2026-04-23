"use client"

import { Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  ACTIVE_TEMPLATE_KEYS,
  DEFAULT_EMPLOYEE_FILTER,
  ROLE_TEMPLATES,
  type EmployeeListFilter,
  type EmployeeStatus,
  type TemplateKey,
} from "@/lib/admin/employee-types"
import { Button } from "@/components/ui/button"

/**
 * Filter + search bar for the employees list. Mirrors the coupons
 * filter component — search box left, 3 select pickers right.
 */
export function EmployeeFilters({
  filter,
  onChange,
}: {
  filter: EmployeeListFilter
  onChange: (next: EmployeeListFilter) => void
}) {
  const hasChange =
    filter.search !== DEFAULT_EMPLOYEE_FILTER.search ||
    filter.status !== DEFAULT_EMPLOYEE_FILTER.status ||
    filter.template !== DEFAULT_EMPLOYEE_FILTER.template ||
    filter.linked !== DEFAULT_EMPLOYEE_FILTER.linked

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative flex-1 min-w-0">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
        />
        <Input
          value={filter.search}
          placeholder="Search by name, email, or title"
          onChange={(e) => onChange({ ...filter, search: e.target.value })}
          className="pl-9"
          aria-label="Search employees"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={filter.status}
          onValueChange={(v) =>
            onChange({ ...filter, status: v as EmployeeListFilter["status"] })
          }
        >
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="suspended">Suspended</SelectItem>
            <SelectItem value="terminated">Terminated</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={filter.template}
          onValueChange={(v) =>
            onChange({ ...filter, template: v as EmployeeListFilter["template"] })
          }
        >
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Role" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All roles</SelectItem>
            {ACTIVE_TEMPLATE_KEYS.map((k) => (
              <SelectItem key={k} value={k}>
                {ROLE_TEMPLATES[k].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={filter.linked}
          onValueChange={(v) =>
            onChange({ ...filter, linked: v as EmployeeListFilter["linked"] })
          }
        >
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Auth link" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Auth (any)</SelectItem>
            <SelectItem value="linked">Linked</SelectItem>
            <SelectItem value="unlinked">Unlinked</SelectItem>
          </SelectContent>
        </Select>

        {hasChange && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange(DEFAULT_EMPLOYEE_FILTER)}
          >
            Reset
          </Button>
        )}
      </div>
    </div>
  )
}

/**
 * Filter an employee list against the active filter state. Exported
 * so the orchestrator can memoize the filtered slice without
 * re-implementing the rules here.
 */
export function applyEmployeeFilter<
  T extends {
    full_name: string
    email: string
    title: string | null
    status: EmployeeStatus
    role_template: TemplateKey
    linked_user_id: string | null
  },
>(rows: T[], filter: EmployeeListFilter): T[] {
  const q = filter.search.trim().toLowerCase()
  return rows.filter((r) => {
    if (filter.status !== "all" && r.status !== filter.status) return false
    if (filter.template !== "all" && r.role_template !== filter.template) return false
    if (filter.linked === "linked" && !r.linked_user_id) return false
    if (filter.linked === "unlinked" && r.linked_user_id) return false
    if (q) {
      const hay = `${r.full_name} ${r.email} ${r.title ?? ""}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}
