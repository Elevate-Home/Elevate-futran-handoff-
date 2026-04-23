"use client"

/**
 * Phase 7.5 — Voice dictate button.
 *
 * A small press-to-talk button that drops in next to any textarea.
 * When the underlying Web Speech API isn't supported, we hide the
 * control entirely — no visual regression on unsupported browsers.
 *
 * Accessibility:
 *   - role=button (native), clear aria-pressed to announce state
 *   - aria-live region reports interim transcript to screen readers
 *   - 44px touch target so a gloved thumb can find it
 */

import { Mic, MicOff, Loader2 } from "lucide-react"
import { useVoiceDictation } from "@/lib/tech/use-voice-dictation"
import { cn } from "@/lib/utils"

export function VoiceDictateButton({
  currentText,
  onAppend,
  disabled,
  className,
  ariaLabel = "Dictate voice note",
}: {
  /**
   * The textarea's current value. We need it so the appended
   * chunk can be joined with a space when the user has already
   * typed (or previously dictated) something.
   */
  currentText: string
  /**
   * Called with the new full text the caller should set on its
   * textarea. We return the whole merged string (not just the
   * new chunk) so the caller doesn't have to know how we
   * formatted the join.
   */
  onAppend: (next: string) => void
  disabled?: boolean
  className?: string
  ariaLabel?: string
}) {
  const v = useVoiceDictation({
    onFinalize: (chunk) => {
      if (!chunk) return
      const trimmed = chunk.trim()
      if (!trimmed) return
      // Capitalize the first char of each new chunk so a multi-pause
      // dictation reads like sentences, not a single run-on block.
      const head = trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
      // If the caller's buffer already ends with terminal punctuation
      // we add a space; otherwise we add ". " to break the last chunk
      // cleanly. If empty, no prefix.
      const needsBoundary =
        currentText.length > 0 && !/[.!?]\s*$/.test(currentText)
      const prefix =
        currentText.length === 0
          ? ""
          : needsBoundary
            ? ". "
            : currentText.endsWith(" ")
              ? ""
              : " "
      onAppend(`${currentText}${prefix}${head}`)
    },
  })

  // Browsers without SpeechRecognition (Firefox, some enterprise
  // browsers) get nothing rendered. Plan decision: no visual
  // regression, the textarea alone works fine.
  if (!v.supported) return null

  const toggle = () => {
    if (v.listening) v.stop()
    else v.start()
  }

  const label = v.listening
    ? "Stop dictation"
    : v.error === "not-allowed"
      ? "Microphone blocked — enable in browser settings"
      : ariaLabel

  return (
    <div className={cn("flex flex-col items-end gap-1", className)}>
      <button
        type="button"
        onClick={toggle}
        disabled={disabled || v.error === "not-allowed"}
        aria-pressed={v.listening}
        aria-label={label}
        data-tech-tap="secondary"
        className={cn(
          "inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border transition",
          v.listening
            ? "border-accent bg-accent/10 text-accent"
            : v.error === "not-allowed"
              ? "border-destructive/40 bg-destructive/5 text-destructive"
              : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
        title={label}
      >
        {v.listening ? (
          // Pulsing dot visual reinforces the live state for hearing-
          // impaired techs. The loader isn't a "busy" state — it's
          // an "actively listening" state.
          <span className="relative flex h-4 w-4 items-center justify-center">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          </span>
        ) : v.error === "not-allowed" ? (
          <MicOff size={14} aria-hidden="true" />
        ) : (
          <Mic size={14} aria-hidden="true" />
        )}
      </button>
      {/* Interim transcript. aria-live so screen readers get updates
          without stealing focus. Clipped to 60 chars so it doesn't
          blow out a tight textarea header row. */}
      {(v.listening || v.interim) && (
        <span
          aria-live="polite"
          className="max-w-[12rem] truncate text-[10px] italic text-muted-foreground"
        >
          {v.interim || "Listening…"}
        </span>
      )}
      {v.error && v.error !== "not-allowed" && v.error !== "unsupported" && (
        <span
          role="alert"
          className="text-[10px] text-destructive"
        >
          Voice error: {v.error}
        </span>
      )}
    </div>
  )
}
