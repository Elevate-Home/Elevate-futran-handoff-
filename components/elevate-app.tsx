'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import { SidebarNav } from '@/components/sidebar-nav'
import { AppHeader } from '@/components/app-header'
import { DashboardFree } from '@/components/dashboard-free'
import { DashboardPaid } from '@/components/dashboard-paid'
import { MySystemPage } from '@/components/my-system-page'
import { SchedulePage } from '@/components/schedule-page'
import { WeatherPage } from '@/components/weather-page'
import { CouponsPage } from '@/components/coupons-page'
import { RewardsPage } from '@/components/rewards-page'
import { LoyaltyPage } from '@/components/loyalty-page'
import { IAQStorePage } from '@/components/iaq-store-page'
import { SystemInsightsPage } from '@/components/system-insights-page'
import { IndoorHealthPage } from '@/components/indoor-health-page'
import { SettingsPage } from '@/components/settings-page'
import { UtilityToolsPage } from '@/components/utility-tools-page'
import { SavingsVaultPage } from '@/components/savings-vault-page'
import { AskATechPage } from '@/components/ask-a-tech-page'
import { CartDrawer } from '@/components/cart-drawer'
import { useUserProfile } from '@/lib/user-profile-context'
import { isPaidTier } from '@/lib/tier-label'
import { cn } from '@/lib/utils'
import { Sparkles, Send, ChevronUp, ChevronDown, Loader2, Play, X, AlertTriangle, ToggleLeft, ToggleRight } from 'lucide-react'
import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport, type UIMessage } from 'ai'
import { getOrCreateActiveConversation, getConversationMessages } from '@/app/actions/chat'

const PAGE_TITLES: Record<string, string> = {
  dashboard: 'Dashboard',
  'my-system': 'My System',
  schedule: 'Schedule Service',
  weather: 'Weather & Air Quality',
  coupons: 'Coupons & Deals',
  loyalty: 'Elevate Credits',
  'iaq-store': 'IAQ Store',
  'system-insights': 'System Insights',
  'indoor-health': 'Indoor Health',
  settings: 'Settings',
  'utility-tools': 'Utility Tools',
  'savings-vault': 'Savings Vault',
  'ask-a-tech': 'Ask a Tech',
}

// Inline Chat Panel - Uses AI SDK 6 with Gemini 3 Flash (fast streaming) + Supabase persistence
function ChatPanel() {
  const { isAuthenticated } = useUserProfile()
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [hydratedMessages, setHydratedMessages] = useState<UIMessage[] | null>(null)
  const [hydrationDone, setHydrationDone] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  // Capture conversationId in a ref so transport callback always sees latest value
  const conversationIdRef = useRef<string | null>(null)
  conversationIdRef.current = conversationId

  const { messages, sendMessage, status, error, setMessages } = useChat({
    transport: new DefaultChatTransport({
      api: '/api/chat',
      prepareSendMessagesRequest: ({ messages: msgs }) => ({
        body: {
          messages: msgs,
          conversationId: conversationIdRef.current,
        },
      }),
    }),
  })

  const isLoading = status === 'streaming' || status === 'submitted'

  // On mount (or when auth flips to true): resolve active conversation + load history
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
        console.error('[v0] ChatPanel hydration error:', e)
      } finally {
        if (!cancelled) setHydrationDone(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [isAuthenticated])

  // Apply hydrated messages into useChat state once available
  useEffect(() => {
    if (hydratedMessages && hydratedMessages.length > 0) {
      setMessages(hydratedMessages)
    }
  }, [hydratedMessages, setMessages])

  // Auto-scroll to newest message
  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, open])

  const handleSend = () => {
    if (!input.trim() || isLoading) return
    sendMessage({ text: input })
    setInput('')
  }

  // Two distinct layouts:
  //   • collapsed -> slim centered pill, ~28px tall, floats above content
  //     so it steals almost no vertical real estate from the page.
  //   • open -> full-width 320px panel anchored to the bottom edge.
  // We honor iOS/Android safe-area insets so the pill never lands under
  // the home-indicator bar.
  if (!open) {
    return (
      <div
        className="fixed left-1/2 -translate-x-1/2 z-[60] w-[min(92vw,22rem)]"
        style={{ bottom: `calc(env(safe-area-inset-bottom, 0px) + 0.75rem)` }}
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open ElevateAI chat"
          className="group w-full flex items-center justify-center gap-2 h-8 rounded-full border border-border/70 bg-card/80 backdrop-blur-xl text-xs font-semibold text-foreground shadow-lg shadow-black/20 hover:bg-card transition-all"
        >
          <Sparkles size={12} className="text-primary" />
          <span>Ask ElevateAI</span>
          {isLoading ? (
            <Loader2 size={12} className="text-primary animate-spin" />
          ) : (
            <ChevronUp size={12} className="text-muted-foreground group-hover:text-foreground transition-colors" />
          )}
        </button>
      </div>
    )
  }

  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-[60] transition-all duration-300 h-80"
      style={{ paddingBottom: `env(safe-area-inset-bottom, 0px)` }}
    >
      <div
        className="h-full flex flex-col rounded-t-2xl border-t border-x border-border/60 bg-card/80 backdrop-blur-xl overflow-hidden"
        style={{ boxShadow: '0 -8px 30px rgba(0,0,0,0.3)' }}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => setOpen(false)}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') setOpen(false)
          }}
          className="flex items-center justify-between px-4 h-12 shrink-0 cursor-pointer hover:bg-secondary/50 transition-colors"
        >
          <span className="flex items-center gap-2">
            <Sparkles size={14} className="text-primary" />
            <span className="text-xs font-semibold text-foreground">Ask ElevateAI</span>
            {isLoading && <Loader2 size={12} className="text-primary animate-spin" />}
          </span>
          <ChevronDown size={14} className="text-muted-foreground" />
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3">
              {!hydrationDone ? (
                <div className="self-start flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 size={12} className="animate-spin" />
                  Loading your conversation...
                </div>
              ) : messages.length === 0 ? (
                <div className="self-start max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed bg-secondary text-foreground">
                  Hi! I&apos;m ElevateAI, your HVAC assistant. I can help with troubleshooting, energy savings, maintenance tips, and more. How can I help?
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={cn(
                      'max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap',
                      m.role === 'assistant' ? 'self-start bg-secondary text-foreground' : 'self-end bg-primary text-primary-foreground'
                    )}
                  >
                    {m.parts.map((part, index) => {
                      if (part.type === 'text') {
                        return <span key={index}>{part.text}</span>
                      }
                      return null
                    })}
                  </div>
                ))
              )}
              {error && (
                <div className="self-start max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed bg-destructive/10 text-destructive border border-destructive/20">
                  Sorry, ElevateAI had trouble responding. Please try again.
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 p-3 border-t border-border/60 shrink-0">
              <input
                type="text"
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    handleSend()
                  }
                }}
                placeholder="Ask ElevateAI about your HVAC..."
                disabled={isLoading}
                className="flex-1 bg-secondary rounded-xl px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none border border-border focus:border-primary transition-colors disabled:opacity-50"
              />
              <button
                onClick={handleSend}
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

// Main App
export function ElevateApp() {
  const { tier, authState, isAuthenticated, isDemo, isTestMode, setTier, exitDemoOrTestMode } = useUserProfile()
  const [page, setPage] = useState('dashboard')
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const nav = useCallback((p: string) => {
    setPage(p)
    setMobileOpen(false)
  }, [])

  // renderPage is hoisted above the mode branches so Demo Mode, Test Mode,
  // and the authenticated app all route through the same page switch. Demo
  // visitors used to see only the dashboard because this lived inside the
  // authenticated return; that made the sidebar feel dead on every other
  // nav item. Each sub-page is in charge of detecting isDemo and gating
  // or mocking its own data.
  function renderPage() {
    switch (page) {
      case 'dashboard':
        return isPaidTier(tier) ? <DashboardPaid onNavigate={nav} /> : <DashboardFree onNavigate={nav} />
      case 'my-system':
        return <MySystemPage onNavigate={nav} />
      case 'schedule':
        return <SchedulePage />
      case 'weather':
        return <WeatherPage />
      case 'coupons':
        return <CouponsPage />
      case 'system-insights':
        return <SystemInsightsPage onNavigate={nav} locked={!isPaidTier(tier)} />
      case 'indoor-health':
        return <IndoorHealthPage onNavigate={nav} locked={!isPaidTier(tier)} />
      case 'loyalty':
        return <LoyaltyPage />
      case 'rewards':
        return <RewardsPage />
      case 'iaq-store':
        return <IAQStorePage />
      case 'utility-tools':
        return <UtilityToolsPage />
      case 'savings-vault':
        return <SavingsVaultPage onNavigate={nav} />
      case 'ask-a-tech':
        return <AskATechPage />
      case 'settings':
        return <SettingsPage />
      default:
        return isPaidTier(tier) ? <DashboardPaid onNavigate={nav} /> : <DashboardFree onNavigate={nav} />
    }
  }

  // Loading state - show spinner
  if (authState === "loading") {
    return (
      <div className="flex h-dvh items-center justify-center" style={{ background: 'var(--background)' }}>
        <div className="text-center">
          <Loader2 size={48} className="text-primary animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    )
  }

  // Demo Mode - toggleable tier, static placeholder data
  if (isDemo) {
    return (
      <div className="flex h-dvh overflow-hidden" style={{ background: 'var(--background)', color: 'var(--foreground)' }}>
        {/* Demo Mode Banner - Sticky floating at top */}
        <div className="fixed top-0 left-0 right-0 z-[100] bg-amber-500/90 backdrop-blur-sm px-4 py-2">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Play size={16} className="text-amber-900" />
              <span className="text-sm font-semibold text-amber-900">DEMO MODE</span>
              <span className="text-xs text-amber-800">Viewing static placeholder data</span>
            </div>
            
            {/* Tier Toggle */}
            <div className="flex items-center gap-3">
              <button
                onClick={() => setTier(tier === 'free' ? 'paid' : 'free')}
                className="flex items-center gap-2 px-3 py-1 rounded-lg bg-amber-600/30 hover:bg-amber-600/50 transition-colors"
              >
                {isPaidTier(tier) ? (
                  <ToggleRight size={16} className="text-amber-900" />
                ) : (
                  <ToggleLeft size={16} className="text-amber-900" />
                )}
                <span className="text-xs font-medium text-amber-900">
                  {isPaidTier(tier) ? 'VIP View' : 'Free View'}
                </span>
              </button>
              
              <button
                onClick={exitDemoOrTestMode}
                className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-amber-600/30 transition-colors"
              >
                <X size={14} className="text-amber-900" />
                <span className="text-xs text-amber-900">Exit Demo</span>
              </button>
            </div>
          </div>
        </div>

        {/* Demo Dashboard with top padding for banner */}
        <div className="flex flex-1 pt-10">
          {mobileOpen && (
            <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden" onClick={() => setMobileOpen(false)} />
          )}
          <div
            className={cn(
              'fixed inset-y-0 left-0 z-50 lg:static lg:z-auto transition-transform duration-300 pt-10',
              mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
            )}
          >
            <SidebarNav
              currentPage={page}
              onNavigate={nav}
              collapsed={collapsed}
              onToggleCollapse={() => setCollapsed(!collapsed)}
            />
          </div>
          <div className="flex flex-col flex-1 min-w-0">
            <AppHeader
              onToggleSidebar={() => setMobileOpen(!mobileOpen)}
              pageTitle={PAGE_TITLES[page] || 'Dashboard'}
            />
            <main className="flex-1 overflow-y-auto pb-12" style={{ paddingBottom: `calc(env(safe-area-inset-bottom, 0px) + 3rem)` }}>
              {renderPage()}
            </main>
          </div>
        </div>
        {page !== 'ask-a-tech' && <ChatPanel />}
      </div>
    )
  }

  // Test Mode - hardcoded VIP access, blank slate for real inputs
  if (isTestMode) {
    return (
      <div className="flex h-dvh overflow-hidden" style={{ background: 'var(--background)', color: 'var(--foreground)' }}>
        {/* Test Mode Banner - Sticky floating at top */}
        <div className="fixed top-0 left-0 right-0 z-[100] bg-red-500/90 backdrop-blur-sm px-4 py-2">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AlertTriangle size={16} className="text-red-100" />
              <span className="text-sm font-semibold text-red-100">TEST MODE</span>
              <span className="text-xs text-red-200">Full VIP access - data not persisted to database</span>
            </div>
            
            <button
              onClick={exitDemoOrTestMode}
              className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-red-600/30 transition-colors"
            >
              <X size={14} className="text-red-100" />
              <span className="text-xs text-red-100">Exit Test Mode</span>
            </button>
          </div>
        </div>

        {/* Full VIP Dashboard with top padding for banner */}
        <div className="flex flex-1 pt-10">
          {mobileOpen && (
            <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden" onClick={() => setMobileOpen(false)} />
          )}
          <div
            className={cn(
              'fixed inset-y-0 left-0 z-50 lg:static lg:z-auto transition-transform duration-300 pt-10',
              mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
            )}
          >
            <SidebarNav
              currentPage={page}
              onNavigate={nav}
              collapsed={collapsed}
              onToggleCollapse={() => setCollapsed(!collapsed)}
            />
          </div>
          <div className="flex flex-col flex-1 min-w-0">
            <AppHeader
              onToggleSidebar={() => setMobileOpen(!mobileOpen)}
              pageTitle={PAGE_TITLES[page] || 'Dashboard'}
            />
            <main className="flex-1 overflow-y-auto pb-12" style={{ paddingBottom: `calc(env(safe-area-inset-bottom, 0px) + 3rem)` }}>
              {renderPage()}
            </main>
          </div>
        </div>
        {page !== 'ask-a-tech' && <ChatPanel />}
      </div>
    )
  }

  // Authenticated state - show full app
  return (
    <div className="flex h-dvh overflow-hidden" style={{ background: 'var(--background)', color: 'var(--foreground)' }}>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden" onClick={() => setMobileOpen(false)} />
      )}
      <div
        className={cn(
          'fixed inset-y-0 left-0 z-50 lg:static lg:z-auto transition-transform duration-300',
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        <SidebarNav
          currentPage={page}
          onNavigate={nav}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed(!collapsed)}
        />
      </div>
      <div className="flex flex-col flex-1 min-w-0">
        <AppHeader
          onToggleSidebar={() => setMobileOpen(!mobileOpen)}
          pageTitle={PAGE_TITLES[page] || 'Dashboard'}
        />
        <main
          className="flex-1 overflow-y-auto pb-12"
          style={{ paddingBottom: `calc(env(safe-area-inset-bottom, 0px) + 3rem)` }}
        >
          {renderPage()}
        </main>
      </div>
      {/* The Ask a Tech tab is itself a full-page chat, so we hide the
          floating ElevateAI pill there to avoid a second chat surface
          stacking on top of the page's own input. */}
      {page !== 'ask-a-tech' && <ChatPanel />}
      <CartDrawer />
    </div>
  )
}
