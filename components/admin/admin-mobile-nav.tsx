"use client"

import { useState } from "react"
import { Menu } from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { AdminSidebarContent } from "./admin-sidebar"

type Props = {
  adminName: string | null
  adminEmail: string | null
  adminAvatarUrl: string | null
}

/**
 * Mobile-only hamburger button + drawer for the admin nav.
 *
 * Below the md breakpoint the desktop `AdminSidebar` is hidden, so we
 * need an alternate way to reach every /admin/* section. This renders
 * a single compact button that opens a Sheet containing the exact same
 * nav body (`AdminSidebarContent`). Clicking a link auto-closes the
 * drawer via the `onNavigate` callback so the admin lands on the new
 * page with an uncluttered viewport.
 *
 * The trigger is `md:hidden` so it disappears on desktop where the
 * persistent sidebar is already visible.
 */
export function AdminMobileNav({
  adminName,
  adminEmail,
  adminAvatarUrl,
}: Props) {
  const [open, setOpen] = useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-border/60 text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          aria-label="Open admin navigation"
        >
          <Menu size={16} />
        </button>
      </SheetTrigger>
      <SheetContent
        side="left"
        // Slightly wider than the desktop rail because the drawer uses
        // the same typography and we want comfortable tap targets.
        className="p-0 w-72 flex flex-col bg-card border-border/60"
      >
        {/*
          SheetContent requires an accessible title for screen readers,
          but our brand header inside AdminSidebarContent already serves
          that purpose visually. Use sr-only so the a11y tree is happy
          without duplicating the label on-screen.
        */}
        <SheetTitle className="sr-only">Admin navigation</SheetTitle>
        <AdminSidebarContent
          adminName={adminName}
          adminEmail={adminEmail}
          adminAvatarUrl={adminAvatarUrl}
          onNavigate={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  )
}
