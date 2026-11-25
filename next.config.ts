import crypto from "node:crypto";
import type { NextConfig } from "next";

const MOTION_BOOTSTRAP_SCRIPT =
  "try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('motion-ok')}catch(e){}";
const MOTION_SCRIPT_SHA256 = crypto
  .createHash("sha256")
  .update(MOTION_BOOTSTRAP_SCRIPT, "utf8")
  .digest("base64");

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
    localPatterns: [
      { pathname: "/**" },
    ],
    remotePatterns: [
      { protocol: "https", hostname: "cdn.shopify.com", pathname: "/**" },
    ],
  },
  async redirects() {
    return [
      {
        source: "/product/filtro-de-agua",
        destination: "/products/quavite-chrome-pro",
        permanent: true,
      },
      {
        source: "/products/filtro-de-agua",
        destination: "/products/quavite-chrome-pro",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/video/geyser-euro.mp4",
        destination:
          "/video/All-Filters.Cl%20__%20Sistema%20de%20agua%20filtrada%20Geyser%20Euro.mp4",
      },
      {
        source: "/video/video2.mp4",
        destination:
          "/video/All-Filters.Cl%20__%20Sistema%20de%20agua%20filtrada%20Geyser%20Euro.mp4",
      },
      {
        source: "/video/man-filtering-tap-water.mp4",
        destination: "/video/Man_filtering_tap_water_1080p_20261027212155.mp4",
      },
      {
        source: "/video/brand-film-1080.mp4",
        destination: "/video/Man_filtering_tap_water_1080p_20261027212155.mp4",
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
        key: "Content-Security-Policy",
        value: `${isProd ? "frame-ancestors 'none'; " : ""}default-src 'self'; base-uri 'self'; object-src 'none'; script-src 'self' 'unsafe-inline' 'sha256-${MOTION_SCRIPT_SHA256}' ${isProd ? "" : "'unsafe-eval' "}https://checkout.wompi.co https://*.mercadopago.com.co https://*.mercadopago.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; media-src 'self' data: blob:; connect-src 'self' https://*.wompi.co https://*.mercadopago.com https://*.mercadopago.com.co https://api.web3forms.com https://formspree.io https://formsubmit.co; form-action 'self' https://checkout.wompi.co https://*.mercadopago.com.co https://*.mercadopago.com;${isProd ? " upgrade-insecure-requests;" : ""}`,
      },
      {
        key: "Content-Security-Policy-Report-Only",
        value: `frame-ancestors 'none'; default-src 'self'; base-uri 'self'; object-src 'none'; script-src 'self' 'sha256-${MOTION_SCRIPT_SHA256}' https://checkout.wompi.co https://*.mercadopago.com.co https://*.mercadopago.com; style-src 'self' https://fonts.googleapis.com; img-src 'self' data: blob: https://cdn.shopify.com; font-src 'self' data: https://fonts.gstatic.com; media-src 'self'; connect-src 'self' https://*.wompi.co https://*.mercadopago.com https://*.mercadopago.com.co https://api.web3forms.com https://formspree.io https://formsubmit.co; form-action 'self' https://checkout.wompi.co https://*.mercadopago.com.co https://*.mercadopago.com; upgrade-insecure-requests;`,
      },
    ];

    const privateNoStoreHeaders = [
      ...securityHeaders,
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
        // Image-sequence frames and the brand film are content-addressed by filename.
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
