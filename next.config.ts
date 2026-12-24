import type { NextConfig } from 'next';

const dev = process.env.NODE_ENV !== 'production';

/**
 * The page may only talk to its own origin and Supabase, so nothing on it can
 * send the on-device data anywhere else. Inline scripts are required by Next's
 * bootstrap and the pre-paint theme script.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co${dev ? ' ws:' : ''}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  typedRoutes: true,
  /**
   * Allows the dev server to be opened from another device on the same network
   * (`http://<your-lan-ip>:3000`) for testing on a real phone. Without this,
   * Next rejects the cross-origin dev/HMR requests.
   *
   * Note this only gets you the UI. Service workers — and therefore installing
   * the app and offline support — require a secure context, which a plain-HTTP
   * LAN address is not. Those need the deployed HTTPS build; see the README.
   */
  allowedDevOrigins: ['10.*.*.*', '192.168.*.*', '172.16.*.*', '127.0.0.1', 'localhost'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: CSP },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default nextConfig;
