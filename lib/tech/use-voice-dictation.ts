"use client"

/**
 * Phase 7.5 — Web Speech API voice dictation hook.
 *
 * This hook wraps the browser's SpeechRecognition API so any tech
 * surface can add push-to-talk dictation with a ~20 line component
 * change. The final transcript is appended to whatever text the
 * caller is managing; audio never leaves the device.
 *
 * Privacy: the raw audio stream is handed to the browser's
 * platform-level speech engine (on Android/iOS that's the OS
 * service; on desktop Chrome it's Google's servers, per Chrome's
 * default). We never capture, buffer, or upload audio ourselves.
 * Only the finalized text makes it into our server actions.
 *
 * Browser support: mobile Chrome / mobile Safari / desktop Chrome
 * ship `webkitSpeechRecognition`. Firefox does not, which is fine
 * because the hook reports `supported: false` and the UI falls
 * back to type-only input without any further branching.
 *
 * Failure modes the caller should render:
 *   - `!supported`  → hide the mic button entirely (or show disabled)
 *   - `error === 'not-allowed'` → "Microphone permission denied.
 *     Enable it in your browser settings to dictate."
 *   - `error === 'no-speech'` → "Didn't catch that — try again."
 *   - any other error → show the raw message; rare.
 */

import { useCallback, useEffect, useRef, useState } from "react"

// The DOM typings for SpeechRecognition ship inconsistent across
// browsers; we declare a slim local interface rather than pull in
// a third-party lib. This keeps the hook runtime-agnostic.
type SREvent = {
  results: ArrayLike<{
    0: { transcript: string }
    isFinal: boolean
    length: number
  }>
  resultIndex: number
}
type SRInstance = {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: SREvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  onstart: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type SRCtor = new () => SRInstance

function getSpeechRecognitionCtor(): SRCtor | null {
  if (typeof window === "undefined") return null
  const w = window as unknown as {
    SpeechRecognition?: SRCtor
    webkitSpeechRecognition?: SRCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export type VoiceDictationState = {
  /** True if the browser exposes SpeechRecognition in any form. */
  supported: boolean
  /** Mic is live right now. */
  listening: boolean
  /** Partial transcript for live UI feedback; cleared on stop. */
  interim: string
  /** Last error code from the underlying event, or null. */
  error: string | null
  start: () => void
  stop: () => void
}

export function useVoiceDictation(opts: {
  /**
   * Called for every finalized chunk. The caller is expected to
   * append this to whatever text field they own. We deliberately
   * don't own the buffer so the caller can mix dictation with
   * typed edits freely.
   */
  onFinalize: (text: string) => void
  /**
   * BCP-47 tag for the recognizer. Defaults to 'en-US'. Callers
   * can pass navigator.language if they want to follow the user's
   * locale.
   */
  lang?: string
}): VoiceDictationState {
  const [supported, setSupported] = useState(false)
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState("")
  const [error, setError] = useState<string | null>(null)

  const recRef = useRef<SRInstance | null>(null)
  const onFinalizeRef = useRef(opts.onFinalize)
  // Keep the latest onFinalize in a ref so the event listener below
  // doesn't need to be recreated every render. (If we recreated it,
  // the live SR instance would still hold a stale closure.)
  useEffect(() => {
    onFinalizeRef.current = opts.onFinalize
  }, [opts.onFinalize])

  useEffect(() => {
    const Ctor = getSpeechRecognitionCtor()
    setSupported(Boolean(Ctor))
  }, [])

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      setError("unsupported")
      return
    }
    // If a previous session is still winding down, reuse its instance
    // to avoid "SpeechRecognition already started" errors.
    if (recRef.current) {
      try {
        recRef.current.abort()
      } catch {
        // abort() can throw when never started; safe to ignore.
      }
      recRef.current = null
    }

    const rec = new Ctor()
    rec.lang = opts.lang ?? "en-US"
    rec.interimResults = true
    // continuous: true keeps listening across pauses. For field notes
    // this is strictly better than one-shot — a tech describing a
    // findings list will naturally pause between items.
    rec.continuous = true

    rec.onstart = () => {
      setListening(true)
      setError(null)
      setInterim("")
    }
    rec.onerror = (e) => {
      setError(e.error ?? "unknown")
      setListening(false)
    }
    rec.onend = () => {
      setListening(false)
      setInterim("")
    }
    rec.onresult = (e) => {
      let finalChunk = ""
      let interimChunk = ""
      // Iterate the new results since the last event. `resultIndex`
      // is where the event delta starts; everything before is
      // already delivered.
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (!r) continue
        const text = r[0]?.transcript ?? ""
        if (r.isFinal) finalChunk += text
        else interimChunk += text
      }
      if (finalChunk) {
        onFinalizeRef.current(finalChunk.trim())
      }
      setInterim(interimChunk.trim())
    }

    try {
      rec.start()
      recRef.current = rec
    } catch (err) {
      // Some browsers throw synchronously if the user revoked the
      // permission mid-session.
      setError(err instanceof Error ? err.message : "start-failed")
      setListening(false)
    }
  }, [opts.lang])

  const stop = useCallback(() => {
    const rec = recRef.current
    if (!rec) return
    try {
      rec.stop()
    } catch {
      // stop() throws if not started; safe to ignore.
    }
  }, [])

  // Tear down on unmount — otherwise a component navigating away
  // mid-dictation would leave the mic hot until GC.
  useEffect(() => {
    return () => {
      const rec = recRef.current
      if (!rec) return
      try {
        rec.abort()
      } catch {
        // ignore
      }
      recRef.current = null
    }
  }, [])

  return { supported, listening, interim, error, start, stop }
}
