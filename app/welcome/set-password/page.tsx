import { redirect } from "next/navigation"
import Image from "next/image"
import { getPreorderStatus } from "@/app/actions/preorders"
import { ActivateForm } from "./activate-form"

/**
 * /welcome/set-password?pid=<preorder_id>
 *
 * Landing page after Stripe Embedded Checkout completes for a brand-new
 * preorder (source='preorder_funnel'). Three possible states:
 *
 *   1. Preorder row doesn't exist or the id is missing -> bounce to /.
 *   2. Preorder is still pending_payment -> show a waiting screen that
 *      polls the status action every couple seconds. The Stripe webhook
 *      usually lands within 1-3s of onComplete, but we give it some grace.
 *   3. Preorder is 'paid' + user_id is null -> render <ActivateForm>.
 *   4. Preorder has already been activated -> friendly "sign in" nudge.
 *
 * Server-rendered on first paint so we never leak a form to someone
 * who wandered in with a random id; the client component handles the
 * polling case without a round-trip if state #2 is the initial read.
 */
type PageProps = {
  searchParams: Promise<{ pid?: string }>
}

export const dynamic = "force-dynamic"

export default async function SetPasswordPage({ searchParams }: PageProps) {
  const { pid } = await searchParams
  if (!pid || typeof pid !== "string") {
    redirect("/")
  }

  const preorderStatus = await getPreorderStatus(pid)
  if (!preorderStatus.ok) {
    // Treat unknown ids as "reservation not found" without leaking
    // whether the row exists. Send them to the home page.
    redirect("/")
  }

  // Already activated -> nudge toward sign-in.
  if (preorderStatus.hasUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center">
          <div className="flex justify-center mb-6">
            <Image
              src="/images/elevate-home-logo.png"
              alt="Elevate Home"
              width={120}
              height={120}
              className="object-contain"
              priority
            />
          </div>
          <h1 className="text-xl font-bold text-foreground mb-2">
            Reservation already activated
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed mb-6">
            This reservation has already been set up with a password. Please sign
            in with the email and password you chose to access your VIP dashboard.
          </p>
          <a
            href="/"
            className="inline-flex items-center justify-center w-full py-3 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-all"
          >
            Go to sign in
          </a>
        </div>
      </div>
    )
  }

  return (
    <ActivateForm
      preorderId={pid}
      initialStatus={preorderStatus.status ?? "pending_payment"}
      email={preorderStatus.email ?? ""}
      firstName={preorderStatus.firstName ?? ""}
    />
  )
}
