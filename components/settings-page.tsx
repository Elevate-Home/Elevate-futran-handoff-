"use client"

import { useEffect, useState, useRef, useTransition } from "react"
import { useUserProfile } from "@/lib/user-profile-context"
import { formatTierLabel, isPaidTier } from "@/lib/tier-label"
import { useTheme, type ThemePreset, themePresets } from "@/lib/theme-context"
import { cn } from "@/lib/utils"
import {
  updateProfile,
  uploadAvatar,
  deleteAccount,
  saveNotificationPreferences,
  changePassword,
  exportUserData,
} from "@/app/actions/settings"
import { VipInfoDialog } from "@/components/vip-info-dialog"
import {
  Settings,
  User,
  Palette,
  Bell,
  Shield,
  LogOut,
  Camera,
  Check,
  ChevronDown,
  Moon,
  Sun,
  Smartphone,
  Loader2,
  Trash2,
  KeyRound,
  ShieldCheck,
  Download,
  Eye,
  EyeOff,
  Clock,
} from "lucide-react"

export function SettingsPage() {
  const {
    tier,
    userName,
    userEmail,
    userAvatarUrl,
    logout,
    setUserProfile,
    notificationPreferences,
    updateNotificationPreferences,
  } = useUserProfile()
  const { theme, setTheme, themes } = useTheme()
  const [activeSection, setActiveSection] = useState<"profile" | "appearance" | "notifications" | "privacy">("profile")
  const [profileName, setProfileName] = useState(userName || "")
  const [profileEmail, setProfileEmail] = useState(userEmail || "")
  // Seed the avatar preview from the authenticated user's saved avatar URL
  // (DB value, or Google OAuth metadata fallback resolved in the context).
  const [avatarPreview, setAvatarPreview] = useState<string | null>(userAvatarUrl ?? null)

  // Keep the avatar in sync if it is populated after initial render (e.g. when
  // auth finishes loading or the user just uploaded a new photo elsewhere).
  useEffect(() => {
    if (userAvatarUrl) setAvatarPreview(userAvatarUrl)
  }, [userAvatarUrl])
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isPending, startTransition] = useTransition()
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const [saveError, setSaveError] = useState<string | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  // Notification toggles are now backed by the user-profile context (persisted to
  // users.notification_prefs JSONB). We auto-save on every flip so there's no
  // separate Save button for this tab — the UI is the state.
  const [notifSaveStatus, setNotifSaveStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  )
  const [notifSaveError, setNotifSaveError] = useState<string | null>(null)

  // ---- Privacy section state --------------------------------------------
  // Single "which panel is open" value gives the section an accordion feel
  // without extra libs — closing one panel opens the next cleanly.
  const [privacyPanel, setPrivacyPanel] = useState<"password" | "2fa" | "data" | null>(null)

  // Change Password form
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showPasswords, setShowPasswords] = useState(false)
  const [pwStatus, setPwStatus] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const [pwError, setPwError] = useState<string | null>(null)

  // Data export
  const [exportStatus, setExportStatus] = useState<"idle" | "loading" | "error">("idle")
  const [exportError, setExportError] = useState<string | null>(null)

  // VIP upgrade flow — used by the "Free Beta Account → Upgrade" button on
  // the Profile tab. Opens VipInfoDialog which auto-chains into the
  // VipReservationDialog preorder funnel.
  const [vipOpen, setVipOpen] = useState(false)

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault()
    setPwError(null)

    // Client-side gate matches server validation so users get instant feedback.
    if (newPassword !== confirmPassword) {
      setPwStatus("error")
      setPwError("New password and confirmation do not match")
      return
    }
    if (newPassword.length < 8) {
      setPwStatus("error")
      setPwError("New password must be at least 8 characters")
      return
    }

    setPwStatus("saving")
    const res = await changePassword({ currentPassword, newPassword })
    if (res.success) {
      setPwStatus("saved")
      // Wipe the fields so an over-the-shoulder glance can't reveal them.
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      setTimeout(() => setPwStatus("idle"), 3000)
    } else {
      setPwStatus("error")
      setPwError(res.error ?? "Could not update password")
    }
  }

  async function handleExportData() {
    setExportStatus("loading")
    setExportError(null)
    try {
      const res = await exportUserData()
      if (!res.success) {
        setExportStatus("error")
        setExportError(res.error)
        return
      }
      // Stream the JSON to disk via a Blob URL. Using a hidden anchor is the
      // only cross-browser way to set a filename without a server round-trip.
      const json = JSON.stringify(res.data, null, 2)
      const blob = new Blob([json], { type: "application/json" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      const stamp = new Date().toISOString().slice(0, 10)
      a.download = `elevate-data-export-${stamp}.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setExportStatus("idle")
    } catch (err) {
      console.error("[v0] exportUserData fatal:", err)
      setExportStatus("error")
      setExportError(err instanceof Error ? err.message : "Unexpected error")
    }
  }

  async function handleToggleNotification(key: "push" | "email" | "sms", nextValue: boolean) {
    // Compute the full next preferences object up front so there's no stale-closure
    // race with the async setState queue.
    const next = { ...notificationPreferences, [key]: nextValue }

    // Optimistic: flip the toggle instantly for a snappy UI.
    updateNotificationPreferences({ [key]: nextValue })
    setNotifSaveStatus("saving")
    setNotifSaveError(null)

    const res = await saveNotificationPreferences(next)
    if (res.success) {
      setNotifSaveStatus("saved")
      setTimeout(() => setNotifSaveStatus("idle"), 2000)
    } else {
      // Revert the optimistic change so the UI never lies.
      updateNotificationPreferences({ [key]: !nextValue })
      setNotifSaveStatus("error")
      setNotifSaveError(res.error)
      setTimeout(() => setNotifSaveStatus("idle"), 5000)
    }
  }

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    // Clear any stale error from a previous failed attempt the moment they retry.
    setSaveError(null)
    if (saveStatus === "error") setSaveStatus("idle")

    try {
      // Downscale to a max 512px JPEG at 85% quality. Avatars end up well under
      // 200KB, dodging the Next.js Server Actions body limit entirely.
      const compressed = await compressImage(file, { maxSize: 512, quality: 0.85 })
      setAvatarFile(compressed)

      const reader = new FileReader()
      reader.onloadend = () => setAvatarPreview(reader.result as string)
      reader.readAsDataURL(compressed)
    } catch (err) {
      // If compression fails (e.g. odd file type), fall back to the raw file.
      // We raised the Server Action body limit to 10MB as a safety net.
      console.error("[v0] avatar compression failed:", err)
      setAvatarFile(file)
      const reader = new FileReader()
      reader.onloadend = () => setAvatarPreview(reader.result as string)
      reader.readAsDataURL(file)
    }
  }

  async function handleSaveProfile() {
    setSaveStatus("saving")
    setSaveError(null)

    try {
      // 1) Upload avatar (if the user picked a new file)
      if (avatarFile) {
        const avatarFormData = new FormData()
        avatarFormData.append("avatar", avatarFile)
        const avatarResult = await uploadAvatar(avatarFormData)
        if (!avatarResult.success) {
          setSaveStatus("error")
          setSaveError(avatarResult.error || "Could not upload photo")
          setTimeout(() => setSaveStatus("idle"), 5000)
          return
        }
        // Push the authoritative DB URL into context and local state so reloads
        // (and other parts of the app that read from context) pick it up.
        if (avatarResult.url) {
          setUserProfile({ userAvatarUrl: avatarResult.url })
          setAvatarPreview(avatarResult.url)
        }
        // Clear the staged file so the next save doesn't re-upload the same image
        setAvatarFile(null)
      }

      // 2) Update display name
      const formData = new FormData()
      formData.append("fullName", profileName)
      const result = await updateProfile(formData)

      if (result.success) {
        setUserProfile({ userName: profileName })
        setSaveStatus("saved")
        setTimeout(() => setSaveStatus("idle"), 2000)
      } else {
        setSaveStatus("error")
        setSaveError(result.error || "Could not save changes")
        setTimeout(() => setSaveStatus("idle"), 5000)
      }
    } catch (err) {
      // Catch network failures or thrown exceptions so the button never stays stuck on "Saving..."
      console.error("[v0] handleSaveProfile fatal:", err)
      setSaveStatus("error")
      setSaveError(err instanceof Error ? err.message : "Unexpected error")
      setTimeout(() => setSaveStatus("idle"), 5000)
    }
  }

  async function handleDeleteAccount() {
    startTransition(async () => {
      const result = await deleteAccount()
      if (result.success) {
        logout()
      }
    })
  }

  const sections = [
    { id: "profile" as const, label: "Profile", icon: User },
    { id: "appearance" as const, label: "Appearance", icon: Palette },
    { id: "notifications" as const, label: "Notifications", icon: Bell },
    { id: "privacy" as const, label: "Privacy", icon: Shield },
  ]

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
          <Settings size={18} className="text-primary" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-foreground">Settings</h2>
          <p className="text-xs text-muted-foreground">Customize your Elevate experience</p>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Sidebar */}
        <div className="lg:col-span-3">
          <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-2 flex flex-col gap-1">
            {sections.map((s) => (
              <button
                key={s.id}
                onClick={() => setActiveSection(s.id)}
                className={cn(
                  "w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors",
                  activeSection === s.id
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                )}
              >
                <s.icon size={18} />
                {s.label}
              </button>
            ))}
            <hr className="border-border my-2" />
            <button
              onClick={logout}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors"
            >
              <LogOut size={18} />
              Sign Out
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="lg:col-span-9 flex flex-col gap-6">
          {activeSection === "profile" && (
            <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6 flex flex-col gap-6">
              <h3 className="text-sm font-semibold text-foreground">Profile Information</h3>

              <div className="flex items-center gap-6">
                <div className="relative">
                  <div className="w-20 h-20 rounded-2xl bg-secondary overflow-hidden flex items-center justify-center">
                    {avatarPreview ? (
                      <img src={avatarPreview} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                      <User size={32} className="text-muted-foreground" />
                    )}
                  </div>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:opacity-90 transition-opacity"
                  >
                    <Camera size={14} />
                  </button>
                  <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">Profile Picture</p>
                  <p className="text-xs text-muted-foreground">Upload a new photo</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1.5">Full Name</label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground focus:border-primary outline-none transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1.5">Email</label>
                <input
                  type="email"
                  value={profileEmail}
                  onChange={(e) => setProfileEmail(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-border bg-secondary text-sm text-foreground focus:border-primary outline-none transition-colors"
                />
              </div>

              <div className="p-4 rounded-xl bg-secondary">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-foreground capitalize">{formatTierLabel(tier)} Account</p>
                    <p className="text-xs text-muted-foreground">
                      {isPaidTier(tier) ? "VIP Subscriber" : "Upgrade for premium features"}
                    </p>
                  </div>
                {!isPaidTier(tier) && (
                  <button
                    onClick={() => setVipOpen(true)}
                    className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity"
                  >
                    Upgrade
                  </button>
                )}
                </div>
              </div>

              {saveStatus === "error" && saveError && (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs leading-relaxed text-destructive"
                >
                  <div className="font-semibold mb-0.5">Save failed</div>
                  <div className="text-destructive/90 break-words">{saveError}</div>
                </div>
              )}

              <button
                onClick={handleSaveProfile}
                disabled={saveStatus === "saving"}
                className="self-start px-6 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
              >
                {saveStatus === "saving" && <Loader2 size={16} className="animate-spin" />}
                {saveStatus === "saved" && <Check size={16} />}
                {saveStatus === "saving"
                  ? "Saving..."
                  : saveStatus === "saved"
                    ? "Saved!"
                    : saveStatus === "error"
                      ? "Try again"
                      : "Save Changes"}
              </button>
            </div>
          )}

          {activeSection === "appearance" && (
            <div className="flex flex-col gap-6">
              <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6">
                <h3 className="text-sm font-semibold text-foreground mb-2">Theme Engine</h3>
                <p className="text-xs text-muted-foreground mb-5">Choose a visual preset for the entire app</p>
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                  {(Object.keys(themes) as ThemePreset[]).map((key) => {
                    const t = themes[key]
                    const isActive = theme === key
                    return (
                      <button
                        key={key}
                        onClick={() => setTheme(key)}
                        className={cn(
                          "relative rounded-2xl border-2 p-4 text-left transition-all",
                          isActive
                            ? "border-primary shadow-[0_0_20px_rgba(247,189,56,0.15)]"
                            : "border-border hover:border-primary/30"
                        )}
                        style={{ background: t.card }}
                      >
                        {isActive && (
                          <div className="absolute top-3 right-3 w-5 h-5 rounded-full flex items-center justify-center" style={{ background: t.primary }}>
                            <Check size={12} style={{ color: t.background }} />
                          </div>
                        )}
                        {/* Mini preview bar */}
                        <div className="flex gap-1.5 mb-3">
                          <div className="w-5 h-5 rounded-full shadow-inner" style={{ background: t.primary }} />
                          <div className="w-5 h-5 rounded-full shadow-inner" style={{ background: t.accent }} />
                          <div className="w-5 h-5 rounded-full shadow-inner" style={{ background: t.elevateGreen }} />
                          <div className="w-5 h-5 rounded-full shadow-inner" style={{ background: t.elevateBlue }} />
                        </div>
                        {/* Mini dashboard preview */}
                        <div className="rounded-lg p-2 mb-3" style={{ background: t.background }}>
                          <div className="flex gap-1.5 mb-1.5">
                            <div className="h-2 rounded-full flex-1" style={{ background: t.secondary }} />
                            <div className="h-2 w-6 rounded-full" style={{ background: t.primary, opacity: 0.5 }} />
                          </div>
                          <div className="flex gap-1.5">
                            <div className="h-6 rounded flex-1" style={{ background: t.secondary }} />
                            <div className="h-6 rounded flex-1" style={{ background: t.secondary }} />
                          </div>
                        </div>
                        <p className="text-sm font-semibold" style={{ color: t.foreground }}>{t.label}</p>
                        <p className="text-[10px] mt-0.5" style={{ color: t.mutedForeground }}>{t.description}</p>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {activeSection === "notifications" && (
            <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Notifications</h3>
                  <p className="text-[11px] text-muted-foreground">Changes save automatically.</p>
                </div>
                {notifSaveStatus === "saving" && (
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Loader2 size={12} className="animate-spin" /> Saving
                  </div>
                )}
                {notifSaveStatus === "saved" && (
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--elevate-green)]">
                    <Check size={12} /> Saved
                  </div>
                )}
              </div>

              {notifSaveStatus === "error" && notifSaveError && (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs leading-relaxed text-destructive"
                >
                  <div className="font-semibold mb-0.5">Could not save preference</div>
                  <div className="text-destructive/90 break-words">{notifSaveError}</div>
                </div>
              )}

              {([
                {
                  key: "push" as const,
                  label: "Push Notifications",
                  desc: "System alerts and reminders",
                  icon: Smartphone,
                },
                {
                  key: "email" as const,
                  label: "Email Alerts",
                  desc: "Important updates",
                  icon: Bell,
                },
                {
                  key: "sms" as const,
                  label: "SMS Alerts",
                  desc: "Critical system alerts only",
                  icon: Bell,
                },
              ]).map((item) => {
                const val = notificationPreferences[item.key]
                return (
                  <div key={item.key} className="flex items-center justify-between p-4 rounded-xl bg-secondary">
                    <div className="flex items-center gap-3">
                      <item.icon size={18} className="text-muted-foreground" />
                      <div>
                        <p className="text-sm font-medium text-foreground">{item.label}</p>
                        <p className="text-[10px] text-muted-foreground">{item.desc}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={val}
                      aria-label={`Toggle ${item.label}`}
                      disabled={notifSaveStatus === "saving"}
                      onClick={() => handleToggleNotification(item.key, !val)}
                      className={cn(
                        "w-10 h-6 rounded-full flex items-center px-1 transition-colors disabled:opacity-60",
                        val ? "bg-primary justify-end" : "bg-border justify-start"
                      )}
                    >
                      <div className="w-4 h-4 rounded-full bg-white" />
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          {activeSection === "privacy" && (
            <div className="rounded-2xl border border-border/60 bg-card/60 backdrop-blur-md p-6 flex flex-col gap-3">
              <h3 className="text-sm font-semibold text-foreground">Privacy &amp; Security</h3>

              {/* --- Change Password expand-panel --- */}
              <PrivacyPanel
                id="password"
                open={privacyPanel === "password"}
                onToggle={() =>
                  setPrivacyPanel(privacyPanel === "password" ? null : "password")
                }
                icon={KeyRound}
                title="Change Password"
                subtitle="Update the password you use to sign in"
              >
                <form onSubmit={handleChangePassword} className="flex flex-col gap-3 mt-3">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                      Current password
                    </label>
                    <input
                      type={showPasswords ? "text" : "password"}
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                      className="w-full px-4 py-3 rounded-xl border border-border bg-background text-sm text-foreground focus:border-primary outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                      New password
                    </label>
                    <input
                      type={showPasswords ? "text" : "password"}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      minLength={8}
                      className="w-full px-4 py-3 rounded-xl border border-border bg-background text-sm text-foreground focus:border-primary outline-none transition-colors"
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      At least 8 characters with a letter and a number.
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                      Confirm new password
                    </label>
                    <input
                      type={showPasswords ? "text" : "password"}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={8}
                      className="w-full px-4 py-3 rounded-xl border border-border bg-background text-sm text-foreground focus:border-primary outline-none transition-colors"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    className="self-start inline-flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showPasswords ? <EyeOff size={12} /> : <Eye size={12} />}
                    {showPasswords ? "Hide passwords" : "Show passwords"}
                  </button>

                  {pwStatus === "error" && pwError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs leading-relaxed text-destructive"
                    >
                      <div className="font-semibold mb-0.5">Could not update password</div>
                      <div className="text-destructive/90 break-words">{pwError}</div>
                    </div>
                  )}
                  {pwStatus === "saved" && (
                    <div
                      role="status"
                      className="rounded-xl border border-[var(--elevate-green)]/40 bg-[var(--elevate-green)]/10 px-4 py-3 text-xs leading-relaxed text-[var(--elevate-green)] flex items-center gap-2"
                    >
                      <Check size={14} />
                      Password updated
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={pwStatus === "saving"}
                    className="self-start px-5 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
                  >
                    {pwStatus === "saving" && <Loader2 size={14} className="animate-spin" />}
                    {pwStatus === "saving" ? "Updating..." : "Update Password"}
                  </button>
                </form>
              </PrivacyPanel>

              {/* --- Two-Factor Authentication (Coming Soon) --- */}
              <PrivacyPanel
                id="2fa"
                open={privacyPanel === "2fa"}
                onToggle={() => setPrivacyPanel(privacyPanel === "2fa" ? null : "2fa")}
                icon={ShieldCheck}
                title="Two-Factor Authentication"
                subtitle="Add an authenticator-app step at sign-in"
                badge={
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <Clock size={10} />
                    Coming Soon
                  </span>
                }
              >
                <div className="mt-3 rounded-xl border border-border/60 bg-background/60 p-4 flex flex-col gap-2">
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    TOTP-based 2FA (Google Authenticator, 1Password, Authy) is on the roadmap
                    for a post-launch release. Your account is currently protected by your
                    password and email-magic-link recovery.
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Want early access? Flip on SMS alerts in Notifications — we&apos;ll text you
                    when 2FA opens for VIP members.
                  </p>
                </div>
              </PrivacyPanel>

              {/* --- Data & Privacy (export) --- */}
              <PrivacyPanel
                id="data"
                open={privacyPanel === "data"}
                onToggle={() => setPrivacyPanel(privacyPanel === "data" ? null : "data")}
                icon={Download}
                title="Data &amp; Privacy"
                subtitle="Download a copy of everything Elevate has on your account"
              >
                <div className="mt-3 flex flex-col gap-3">
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Exports a JSON file containing your profile, comfort preferences, system
                    specs, telemetry logs, loyalty ledger, service appointments, saved rebates,
                    and chat history. Use it for personal records or to import elsewhere.
                  </p>

                  {exportStatus === "error" && exportError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs leading-relaxed text-destructive"
                    >
                      <div className="font-semibold mb-0.5">Export failed</div>
                      <div className="text-destructive/90 break-words">{exportError}</div>
                    </div>
                  )}

                  <button
                    onClick={handleExportData}
                    disabled={exportStatus === "loading"}
                    className="self-start px-5 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
                  >
                    {exportStatus === "loading" ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Download size={14} />
                    )}
                    {exportStatus === "loading" ? "Preparing..." : "Download my data"}
                  </button>

                  <p className="text-[11px] text-muted-foreground">
                    To permanently remove your data, use <span className="font-semibold text-foreground">Delete Account</span> below.
                  </p>
                </div>
              </PrivacyPanel>

              <hr className="border-border" />
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className="w-full p-4 rounded-xl border border-destructive/30 text-destructive text-sm font-medium hover:bg-destructive/10 transition-colors"
              >
                Delete Account
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Delete Account Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-card rounded-2xl p-6 max-w-md w-full border border-border">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center">
                <Trash2 size={20} className="text-destructive" />
              </div>
              <h3 className="text-lg font-semibold text-foreground">Delete Account</h3>
            </div>
            <p className="text-sm text-muted-foreground mb-6">
              This action cannot be undone. All your data, including your comfort profile, system specs, and account information will be permanently deleted.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 px-4 py-3 rounded-xl border border-border text-sm font-medium hover:bg-secondary transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteAccount}
                disabled={isPending}
                className="flex-1 px-4 py-3 rounded-xl bg-destructive text-destructive-foreground text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isPending && <Loader2 size={16} className="animate-spin" />}
                {isPending ? "Deleting..." : "Delete Account"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIP info + reservation chain used by the Profile tab's Upgrade
          button. Rendered at the root so it overlays the sidebar + main
          content on every section, not just Profile. */}
      <VipInfoDialog open={vipOpen} onOpenChange={setVipOpen} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// PrivacyPanel — accordion row used inside Settings → Privacy. Collapsed state
// shows an icon + title + chevron; expanded state renders children below the
// header. Kept local to settings-page.tsx because this is the only surface
// that uses this accordion pattern today.
// ---------------------------------------------------------------------------
type PrivacyPanelProps = {
  id: string
  open: boolean
  onToggle: () => void
  icon: React.ComponentType<{ size?: number; className?: string }>
  title: string
  subtitle?: string
  badge?: React.ReactNode
  children: React.ReactNode
}

function PrivacyPanel({
  id,
  open,
  onToggle,
  icon: Icon,
  title,
  subtitle,
  badge,
  children,
}: PrivacyPanelProps) {
  const regionId = `privacy-panel-${id}`
  return (
    <div className="rounded-xl bg-secondary/60 border border-border/40 overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={regionId}
        className="w-full flex items-center gap-3 p-4 text-left hover:bg-secondary transition-colors"
      >
        <div className="w-9 h-9 rounded-lg bg-background/80 flex items-center justify-center shrink-0">
          <Icon size={16} className="text-muted-foreground" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold text-foreground">{title}</p>
            {badge}
          </div>
          {subtitle && (
            <p className="text-[11px] text-muted-foreground leading-relaxed mt-0.5">
              {subtitle}
            </p>
          )}
        </div>
        <ChevronDown
          size={16}
          className={`text-muted-foreground shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div id={regionId} className="px-4 pb-4">
          {children}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// compressImage — client-side downscale + JPEG re-encode.
// Uses the browser's <canvas> so there is no dependency. Preserves aspect ratio.
// Returns a new File (type: image/jpeg) suitable for upload.
// ---------------------------------------------------------------------------
async function compressImage(
  file: File,
  { maxSize = 512, quality = 0.85 }: { maxSize?: number; quality?: number } = {},
): Promise<File> {
  // GIFs and tiny files: skip compression to preserve animation / avoid waste.
  if (file.type === "image/gif" || file.size < 100 * 1024) return file

  const dataUrl: string = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file"))
    reader.readAsDataURL(file)
  })

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error("Could not decode image"))
    el.src = dataUrl
  })

  const ratio = Math.min(1, maxSize / Math.max(img.width, img.height))
  const targetW = Math.round(img.width * ratio)
  const targetH = Math.round(img.height * ratio)

  const canvas = document.createElement("canvas")
  canvas.width = targetW
  canvas.height = targetH
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas 2D context unavailable")
  ctx.drawImage(img, 0, 0, targetW, targetH)

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", quality),
  )
  if (!blob) throw new Error("Could not encode compressed image")

  // Preserve the original base name but force .jpg extension & image/jpeg type.
  const baseName = file.name.replace(/\.[^.]+$/, "") || "avatar"
  return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" })
}
