"use client"

import { useState, useCallback, useEffect, useRef } from "react"

interface SplashScreenProps {
  onFinished: () => void
  /**
   * When true, the splash holds on its final video frame after the
   * video ends instead of immediately fading out. The caller flips
   * this to false once it's ready (e.g. auth has finished
   * hydrating), at which point the splash fades and calls
   * `onFinished`. This collapses the "splash → generic loading
   * spinner → app" two-step into a single transition for users
   * whose auth takes longer than the video to resolve.
   *
   * An absolute 8s safety timer still fires regardless of this
   * flag so a stuck caller can never strand the user on the splash.
   */
  holdUntilReady?: boolean
}

/**
 * Splash / loading screen for Elevate Home.
 *
 * Plays a pre-rendered MP4 of the Elevate → Elevate Home logo transition
 * (home outline draws in, then "HOME" floats into place). The video is
 * ~6s long. When its `ended` event fires — or after an 8s safety timeout
 * if the event is missed for any reason — we fade out and call
 * `onFinished`.
 *
 * Notes:
 *  - `playsInline` + `muted` + `autoPlay` is the combination required
 *    for autoplay on iOS Safari and modern mobile Chrome.
 *  - `preload="auto"` avoids a visible pause between the component
 *    mounting and the first frame rendering.
 *  - A "Skip" button lets the user dismiss the splash early.
 *  - `holdUntilReady` lets the caller hold the splash on its final
 *    frame while auth / first-paint work is still in flight.
 */
export function SplashScreen({
  onFinished,
  holdUntilReady = false,
}: SplashScreenProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [fadeOut, setFadeOut] = useState(false)
  const [videoEnded, setVideoEnded] = useState(false)
  const finishedRef = useRef(false)
  // Track holdUntilReady in a ref so the video-end / safety-timer
  // callbacks see the latest value without re-binding. (If we read
  // the prop directly in those callbacks they'd capture the
  // mount-time value — which for a transient true→false transition
  // would mean we never release the hold.)
  const holdRef = useRef(holdUntilReady)
  holdRef.current = holdUntilReady

  const handleFinish = useCallback(() => {
    if (finishedRef.current) return
    finishedRef.current = true
    setFadeOut(true)
    setTimeout(onFinished, 500)
  }, [onFinished])

  // Video-end handler. If the caller is still not ready, we record
  // that the video ended and let the effect below release the hold
  // when holdUntilReady flips to false. Otherwise we finish now.
  const handleVideoEnd = useCallback(() => {
    setVideoEnded(true)
    if (!holdRef.current) handleFinish()
  }, [handleFinish])

  // Release the hold as soon as the caller signals ready — but only
  // if the video has already ended, so we don't cut the animation
  // short for users whose auth resolved in <6s (the common case).
  useEffect(() => {
    if (!holdUntilReady && videoEnded) handleFinish()
  }, [holdUntilReady, videoEnded, handleFinish])

  // Safety net: if the video fails to load, is blocked from autoplaying,
  // its `ended` event is missed, OR the caller hangs forever on
  // holdUntilReady, we still advance after 8s. The video itself is ~6s,
  // so 8s gives 2s of headroom plus a hard ceiling on hold time.
  useEffect(() => {
    const timer = setTimeout(handleFinish, 8000)
    return () => clearTimeout(timer)
  }, [handleFinish])

  return (
    <div
      className={`fixed inset-0 z-[9999] bg-background flex items-center justify-center transition-opacity duration-500 ${
        fadeOut ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      {/* Video sized to fit the viewport while preserving aspect ratio.
          object-contain keeps the full 1:1 lockup visible on every screen;
          the outer container's bg-background fills any letterboxing with
          the app's true black so the transition to the dashboard is seamless. */}
      <video
        ref={videoRef}
        src="/videos/elevate-splash.mp4"
        autoPlay
        muted
        playsInline
        preload="auto"
        onEnded={handleVideoEnd}
        onError={handleFinish}
        className="w-full h-full max-w-[min(90vw,520px)] max-h-[min(90vh,520px)] object-contain"
        aria-label="Elevate Home"
      />

      {/* Skip */}
      <button
        onClick={handleFinish}
        className="absolute bottom-10 text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        Skip
      </button>
    </div>
  )
}
