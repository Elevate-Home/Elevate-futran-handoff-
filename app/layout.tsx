import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { Suspense } from 'react'
import { MaintenanceBanner } from '@/components/maintenance-banner'
import './globals.css'

const _geist = Geist({ subsets: ["latin"] });
const _geistMono = Geist_Mono({ subsets: ["latin"] });

export const viewport: Viewport = {
  themeColor: '#050505',
  width: 'device-width',
  initialScale: 1,
  userScalable: false,
}

export const metadata: Metadata = {
  title: 'Elevate Heating & Cooling',
  description: 'AI-Powered Smart Comfort Companion App by Elevate KS Pros',
  generator: 'v0.app',
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  // Force full rebuild - cache invalidation v1
  return (
    <html lang="en">
      <body className="font-sans antialiased bg-background text-foreground">
        <Suspense fallback={null}>
          {/* Server component; renders nothing when maintenance_mode is false. */}
          <MaintenanceBanner />
        </Suspense>
        {children}
        <Analytics />
      </body>
    </html>
  )
}
