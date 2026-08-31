import type { NextConfig } from 'next';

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
        // Security headers. CSP is intentionally omitted here because Next injects
        // inline bootstrap scripts; it is applied via middleware with a nonce instead.
        source: '/:path*',
        headers: [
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
