import { redirect } from "next/navigation"

/**
 * /tech is the entry point; real work lives under /tech/console.
 * Redirect rather than render so the bottom-nav active state is
 * never ambiguous.
 */
export default function TechIndexPage() {
  redirect("/tech/console")
}
