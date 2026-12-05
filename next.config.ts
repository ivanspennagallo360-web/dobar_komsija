import path from "node:path";

import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";

// CSP bez nonce-a: nonce bi sve stranice učinio dinamičkim (gubi se statični shell),
// pa script-src ostaje 'self' 'unsafe-inline'. Korist daju ostala pravila: veze samo
// ka našem serveru, slike samo sa OSM-a, bez ugrađivanja u tuđe stranice.
// Samo u produkciji: dev server (HMR, eval) traži labavija pravila.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

// Osnovni sigurnosni headeri za sve odgovore.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  // OSM pločice traže Referer; za druge domene šalje se samo origin.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // GPS samo za našu stranicu; kamera i mikrofon nisu potrebni.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
  ...(isProduction ? [{ key: "Content-Security-Policy", value: contentSecurityPolicy }] : []),
];

// Service worker: uvek sveža verzija, i sopstveni CSP (pločice preuzima sam worker).
const serviceWorkerHeaders = [
  { key: "Content-Type", value: "application/javascript; charset=utf-8" },
  { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
  {
    key: "Content-Security-Policy",
    value: "default-src 'self'; connect-src 'self' https://tile.openstreetmap.org; script-src 'self'",
  },
];

const nextConfig: NextConfig = {
  // Dev server sa telefona na kućnoj mreži (npr. https://192.168.1.9:3000).
  // Bez ovoga Next blokira HMR i fontove za svaku adresu osim localhost-a.
  allowedDevOrigins: ["192.168.*.*"],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Bez interneta navigacija i Server Actions čekaju vezu umesto greške; useOffline().
    useOffline: true,
  },
  turbopack: {
    // Koren projekta je ova fascikla (inače Next nađe package-lock.json u home folderu).
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/sw.js", headers: serviceWorkerHeaders },
    ];
  },
};

export default nextConfig;
