import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ThemeScript } from '@/components/system/ThemeScript';
import { ToastProvider } from '@/components/ui/Toast';
import { ServiceWorker } from '@/components/system/ServiceWorker';

export const metadata: Metadata = {
  title: {
    default: 'Grind — Personal Life OS',
    template: '%s · Grind',
  },
  description:
    'A calm daily system for habits, tasks, water, journalling, focus and reading. Know how your day is going in three seconds.',
  applicationName: 'Grind',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Grind',
    statusBarStyle: 'default',
  },
  formatDetection: { telephone: false, date: false, address: false, email: false },
  // This is a private personal tracker; it should never appear in a search index.
  robots: { index: false, follow: false, nocache: true },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Zoom must stay available — disabling it is an accessibility failure. The
  // 16px minimum font size on inputs is what stops iOS auto-zooming instead.
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fafaf9' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0b' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-[100dvh] bg-canvas text-ink antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:z-[100] focus:top-3 focus:left-3 focus:px-4 focus:py-2 focus:rounded-[12px] focus:bg-accent focus:text-accent-fg focus:font-medium"
        >
          Skip to content
        </a>
        <ToastProvider>{children}</ToastProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
