/**
 * Client-side CSV export helper for the admin console.
 *
 * Pure utility — takes a set of rows plus a column schema and produces
 * a Blob the caller can download via an anchor click. Handles the three
 * gotchas that always bite naive CSV implementations:
 *
 *   1. Values containing commas, quotes, or newlines must be wrapped in
 *      double-quotes, with inner double-quotes doubled up.
 *   2. Excel on Windows sniffs BOM-less UTF-8 as ASCII, mangling any
 *      non-ASCII name. Prepending the UTF-8 BOM (\uFEFF) fixes it
 *      without breaking any other tool.
 *   3. Line endings must be CRLF for maximum compatibility (RFC 4180
 *      recommends it and Excel still cares).
 */

export type CsvColumn<T> = {
  /** Header cell text. */
  label: string
  /** Extract the raw value for this column from a row. */
  value: (row: T) => string | number | null | undefined
}

/**
 * Escape a single cell value according to RFC 4180.
 * Always wraps in quotes for simplicity; the extra bytes are cheap and
 * it avoids the "did I need to quote this?" bug class entirely.
 */
function escapeCell(v: unknown): string {
  if (v === null || v === undefined) return '""'
  const s = String(v)
  return `"${s.replace(/"/g, '""')}"`
}

/**
 * Build a CSV Blob from rows + columns.
 */
export function toCsvBlob<T>(rows: T[], columns: CsvColumn<T>[]): Blob {
  const lines: string[] = []
  lines.push(columns.map((c) => escapeCell(c.label)).join(","))
  for (const row of rows) {
    lines.push(columns.map((c) => escapeCell(c.value(row))).join(","))
  }
  // UTF-8 BOM + CRLF line endings for Excel compatibility.
  const body = "\uFEFF" + lines.join("\r\n")
  return new Blob([body], { type: "text/csv;charset=utf-8;" })
}

/**
 * Trigger a download in the browser for a given Blob. Safe to call from
 * a click handler or useEffect. Cleans up the object URL on the next
 * frame so the garbage collector can reclaim it.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  if (typeof document === "undefined") return
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.style.display = "none"
  document.body.appendChild(a)
  a.click()
  // Defer revocation so the browser has time to start the download.
  requestAnimationFrame(() => {
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  })
}

/**
 * One-shot helper: build a CSV and immediately download it. Most admin
 * code will call this rather than the two pieces separately.
 */
export function downloadCsv<T>(
  rows: T[],
  columns: CsvColumn<T>[],
  filename: string,
): void {
  downloadBlob(toCsvBlob(rows, columns), filename)
}
