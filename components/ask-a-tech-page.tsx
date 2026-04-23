"use client"

import { useState, useEffect, useRef } from "react"
import { useChat } from "@ai-sdk/react"
import { DefaultChatTransport, type UIMessage } from "ai"
import { useUserProfile } from "@/lib/user-profile-context"
import { isPaidTier } from "@/lib/tier-label"
import { getOrCreateActiveConversation, getConversationMessages } from "@/app/actions/chat"
import { MessageCircleQuestion, Zap, Shield, Activity, Send, Loader2, Sparkles } from "lucide-react"
import { cn } from "@/lib/utils"

const freeTopics = [
  { icon: <MessageCircleQuestion size={18} />, title: "AC not cooling", description: "Troubleshoot common cooling issues" },
  { icon: <MessageCircleQuestion size={18} />, title: "Strange noises", description: "Identify common HVAC sounds" },
  { icon: <MessageCircleQuestion size={18} />, title: "Thermostat issues", description: "Basic thermostat troubleshooting" },
  { icon: <MessageCircleQuestion size={18} />, title: "High energy bills", description: "Tips to reduce HVAC costs" },
  { icon: <MessageCircleQuestion size={18} />, title: "Filter replacement", description: "Filter maintenance guidance" },
  { icon: <MessageCircleQuestion size={18} />, title: "Furnace problems", description: "Basic heating troubleshooting" },
]

const paidTopics = [
  { icon: <Activity size={18} />, title: "Analyze my system", description: "AI reviews your live telemetry" },
  { icon: <Shield size={18} />, title: "Efficiency check", description: "SEER2/HSPF analysis from sensors" },
  { icon: <Zap size={18} />, title: "Optimal settings", description: "AI-recommended thermostat settings" },
  { icon: <Activity size={18} />, title: "Runtime analysis", description: "Are my runtimes normal?" },
]

export function AskATechPage() {
  const { tier, isAuthenticated } = useUserProfile()
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [hydratedMessages, setHydratedMessages] = useState<UIMessage[] | null>(null)
  const [hydrationDone, setHydrationDone] = useState(false)
  const isPaid = isPaidTier(tier)
  const [input, setInput] = useState("")
  const scrollRef = useRef<HTMLDivElement>(null)
  // Ref so the transport callback always sees the latest conversationId
  const conversationIdRef = useRef<string | null>(null)
  conversationIdRef.current = conversationId

  const { messages, sendMessage, status, error, setMessages } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
      prepareSendMessagesRequest: ({ messages: msgs }) => ({
        body: {
          messages: msgs,
          conversationId: conversationIdRef.current,
        },
      }),
    }),
  })

  const isLoading = status === "streaming" || status === "submitted"

  // On mount (or when auth flips): resolve active conversation + load history.
  // This is what gives ElevateAI persistent memory across sessions.
  useEffect(() => {
    let cancelled = false
    if (!isAuthenticated) {
      setHydrationDone(true)
      return
    }
    ;(async () => {
      try {
        const convRes = await getOrCreateActiveConversation()
        if (cancelled) return
        if (!convRes.success || !convRes.conversationId) {
          setHydrationDone(true)
          return
        }
        setConversationId(convRes.conversationId)
        const histRes = await getConversationMessages(convRes.conversationId)
        if (cancelled) return
        if (histRes.success && histRes.messages.length > 0) {
          setHydratedMessages(histRes.messages)
        }
      } catch (e) {
        console.error("[v0] AskATech hydration error:", e)
      } finally {
        if (!cancelled) setHydrationDone(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [isAuthenticated])

  // Apply hydrated history into useChat state once loaded
  useEffect(() => {
    if (hydratedMessages && hydratedMessages.length > 0) {
      setMessages(hydratedMessages)
    }
  }, [hydratedMessages, setMessages])

  // One-shot composer prefill. Other surfaces (e.g. Savings Vault's
  // "Ask Elevate AI" CTA) can drop a starter question into
  // sessionStorage under `elevate-ask-a-tech-prefill` and route the
  // user here. We pop it into the input box and clear the key so a
  // tab switch or a second navigation from elsewhere doesn't
  // re-trigger the prefill. We don't auto-send — the user still
  // has the final say and can edit before pressing Send.
  useEffect(() => {
    if (typeof window === "undefined") return
    try {
      const prefill = sessionStorage.getItem("elevate-ask-a-tech-prefill")
      if (prefill) {
        setInput(prefill)
        sessionStorage.removeItem("elevate-ask-a-tech-prefill")
      }
    } catch {
      // sessionStorage unavailable (private mode, SSR edge, etc.) —
      // safe to ignore; the composer opens empty.
    }
  }, [])

  // Auto-scroll on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages])

  const handleSend = (text?: string) => {
    const messageText = text || input
    if (!messageText.trim() || isLoading) return
    sendMessage({ text: messageText })
    setInput("")
  }

  const handleTopicClick = (title: string) => {
    handleSend(`Help me with: ${title}`)
  }

  return (
    // The floating ElevateAI pill is hidden by the parent on this page
    // (Ask a Tech is itself a full-page chat), so standard page padding
    // is fine. h-full is required so the nested `flex-1` on the chat
    // container has a definite parent height to expand into.
    <div className="p-4 lg:p-6 flex flex-col gap-6 h-full">
      <div>
        <h2 className="text-lg font-semibold text-foreground">
          {isPaid ? "Ask a Tech+" : "Ask a Tech"}
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          {isPaid
            ? "Get expert AI advice powered by your live system data."
            : "Get HVAC troubleshooting help from ElevateAI, your AI technician assistant."}
        </p>
      </div>

      {isPaid && (
        <div className="flex items-center gap-3 p-4 rounded-2xl border border-[var(--elevate-green)]/20 bg-[var(--elevate-green)]/5">
          <Zap size={18} className="text-[var(--elevate-green)] shrink-0" />
          <div>
            <p className="text-sm font-semibold text-[var(--elevate-green)]">Enhanced with Live Data</p>
            <p className="text-xs text-muted-foreground">Your system telemetry feeds the AI for personalized advice.</p>
          </div>
        </div>
      )}

      {/* Quick Topics */}
      <div>
        <h3 className="text-sm font-medium text-muted-foreground mb-3">Quick Topics</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {freeTopics.map((topic) => (
            <button
              key={topic.title}
              onClick={() => handleTopicClick(topic.title)}
              disabled={isLoading}
              className="flex items-start gap-3 p-4 rounded-xl border border-border bg-card hover:border-primary/30 transition-colors text-left disabled:opacity-50"
            >
              <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 text-primary">
                {topic.icon}
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">{topic.title}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{topic.description}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {isPaid && (
        <div>
          <h3 className="text-sm font-medium text-muted-foreground mb-3">Elevate Home Insights</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            {paidTopics.map((topic) => (
              <button
                key={topic.title}
                onClick={() => handleTopicClick(topic.title)}
                disabled={isLoading}
                className="flex items-start gap-3 p-4 rounded-xl border border-[var(--elevate-green)]/20 bg-[var(--elevate-green)]/5 hover:border-[var(--elevate-green)]/40 transition-colors text-left disabled:opacity-50"
              >
                <div className="w-9 h-9 rounded-lg bg-[var(--elevate-green)]/20 flex items-center justify-center shrink-0 text-[var(--elevate-green)]">
                  {topic.icon}
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">{topic.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{topic.description}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {!isPaid && (
        <div className="rounded-2xl border border-primary/20 bg-primary/5 p-6">
          <h3 className="text-sm font-semibold text-primary mb-1">Upgrade for AI-Powered Diagnostics</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            VIP members get Ask a Tech+ with AI analysis powered by real-time sensor data from your home.
          </p>
        </div>
      )}

      {/* Chat Messages */}
      <div className="flex-1 min-h-[300px] rounded-2xl border border-border bg-card overflow-hidden flex flex-col">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-border bg-secondary/30">
          <Sparkles size={14} className="text-primary" />
          <span className="text-xs font-semibold text-foreground">ElevateAI - Your HVAC Assistant</span>
          {isLoading && <Loader2 size={12} className="text-primary animate-spin ml-auto" />}
        </div>
        
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
          {!hydrationDone ? (
            <div className="flex-1 flex items-center justify-center text-xs text-muted-foreground gap-2">
              <Loader2 size={14} className="animate-spin" />
              Loading your conversation...
            </div>
          ) : messages.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mb-3">
                <MessageCircleQuestion size={24} className="text-primary" />
              </div>
              <p className="text-sm text-muted-foreground">
                Ask me anything about your HVAC system, energy savings, or home comfort.
              </p>
            </div>
          ) : (
            messages.map((message) => (
              <div
                key={message.id}
                className={cn(
                  "max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap",
                  message.role === "assistant"
                    ? "self-start bg-secondary text-foreground"
                    : "self-end bg-primary text-primary-foreground"
                )}
              >
                {message.parts.map((part, index) => {
                  if (part.type === "text") {
                    return <span key={index}>{part.text}</span>
                  }
                  return null
                })}
              </div>
            ))
          )}
          {error && (
            <div className="self-start max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed bg-destructive/10 text-destructive border border-destructive/20">
              Sorry, ElevateAI had trouble responding. Please try again in a moment.
            </div>
          )}
        </div>

        {/* Input */}
        <div className="flex items-center gap-2 p-3 border-t border-border bg-secondary/30">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
            placeholder="Ask ElevateAI about your HVAC..."
            disabled={isLoading}
            className="flex-1 bg-card rounded-xl px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none border border-border focus:border-primary transition-colors disabled:opacity-50"
          />
          <button
            onClick={() => handleSend()}
            disabled={isLoading || !input.trim()}
            className="p-2.5 rounded-xl bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {isLoading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          </button>
        </div>
      </div>
    </div>
  )
}
