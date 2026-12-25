import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: ["localhost", "127.0.0.1", "192.168.1.9"],
  turbopack: {
    ...(process.env.VERCEL ? {} : { root: process.cwd() }),
    rules: {
      "**/globals.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    unoptimized: true,
    formats: ["image/avif", "image/webp"],
    qualities: [60, 75, 85],
    deviceSizes: [640, 828, 1080, 1280, 1600, 1920, 2560],
    localPatterns: [{ pathname: "/**" }],
    remotePatterns: [
      { protocol: "https", hostname: "cdn.shopify.com", pathname: "/**" },
    ],
  },
  async redirects() {
    return [
      {
        source: "/product/:handle",
        destination: "/products/:handle",
        permanent: true,
      },
    ];
  },
  async headers() {
    const isProd = process.env.NODE_ENV === "production";
    const securityHeaders = [
      ...(isProd ? [{ key: "X-Frame-Options", value: "DENY" }] : []),
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-DNS-Prefetch-Control", value: "on" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      {
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains; preload",
      },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=(), browsing-topics=(), payment=(self)",
      },
      {
        // Active CSP without SHA-256 script hashes so Next.js Suspense streaming and ImageSequence hydration are never blocked.
        key: "Content-Security-Policy",
        value: `${isProd ? "frame-ancestors 'none'; " : ""}base-uri 'self'; object-src 'none'; worker-src 'self'; manifest-src 'self'; form-action 'self' https://checkout.wompi.co https://*.mercadopago.com.co https://*.mercadopago.com; report-uri /api/v1/csp-report;`,
      },
      {
        // Report-Only CSP strictly omits frame-ancestors (invalid in Report-Only), permits dev HMR/eval in non-prod, and reports anomalies to /api/v1/csp-report.
        key: "Content-Security-Policy-Report-Only",
        value: `default-src 'self'; base-uri 'self'; object-src 'none'; worker-src 'self'; manifest-src 'self'; script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"} https://checkout.wompi.co https://*.mercadopago.com.co https://*.mercadopago.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; media-src 'self' data: blob:; connect-src 'self'${isProd ? "" : " ws: wss: http: https:"} https://*.wompi.co https://*.mercadopago.com https://*.mercadopago.com.co https://api.web3forms.com https://formspree.io https://formsubmit.co; form-action 'self' https://checkout.wompi.co https://*.mercadopago.com.co https://*.mercadopago.com; report-uri /api/v1/csp-report;`,
      },
    ];

    const privateNoStoreHeaders = [
      { key: "Cache-Control", value: "private, no-store, no-cache, must-revalidate" },
      { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
    ];

    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        source: "/admin",
        headers: privateNoStoreHeaders,
      },
      {
        source: "/admin/:path*",
        headers: privateNoStoreHeaders,
      },
      {
        source: "/api/:path*",
        headers: privateNoStoreHeaders,
      },
      {
        source: "/checkout",
        headers: privateNoStoreHeaders,
      },
      {
        source: "/checkout/:path*",
        headers: privateNoStoreHeaders,
      },
      {
        source: "/rastrear",
        headers: privateNoStoreHeaders,
      },
      {
        source: "/rastrear/:path*",
        headers: privateNoStoreHeaders,
      },
      {
        source: "/cart",
        headers: privateNoStoreHeaders,
      },
      {
        source: "/cart/:path*",
        headers: privateNoStoreHeaders,
      },
      {
        source: "/account",
        headers: privateNoStoreHeaders,
      },
      {
        source: "/account/:path*",
        headers: privateNoStoreHeaders,
      },
      {
        // Image-sequence frames and industrial plant videos are content-addressed by filename.
        source: "/:dir(sequence|video)/:path*",
        headers: [
          ...securityHeaders,
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
    ];
  },
};

export default nextConfig;
