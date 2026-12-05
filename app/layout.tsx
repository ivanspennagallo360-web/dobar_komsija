import type { Metadata, Viewport } from 'next'
import { Geist } from 'next/font/google'

import { ServiceWorkerRegistrar } from '@/components/pwa/ServiceWorkerRegistrar'
import { ThemeScript } from '@/components/theme/ThemeScript'
import { ThemeWatcher } from '@/components/theme/ThemeWatcher'
import './globals.css'

// latin-ext: slova č ć š ž đ
const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin', 'latin-ext'],
})

export const metadata: Metadata = {
  title: {
    default: 'Dobar Komšija',
    template: '%s · Dobar Komšija',
  },
  description: 'Klijenti i odvoz otpada u Kragujevcu',
  applicationName: 'Dobar Komšija',
  appleWebApp: {
    capable: true,
    title: 'Komšija',
    statusBarStyle: 'default',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Potrebno za env(safe-area-inset-*) na telefonima sa zaobljenim ekranom.
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#111c1b' },
  ],
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="sr-Latn" className={geistSans.variable} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <ThemeWatcher />
        <ServiceWorkerRegistrar />
        {children}
      </body>
    </html>
  )
}
