import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";
// Without web/.env.local these are the addresses the pages use by themselves.
const apis = [
  process.env.NEXT_PUBLIC_VOICE_API_URL ?? "http://localhost:8001",
  process.env.NEXT_PUBLIC_RAG_API_URL ?? "http://localhost:8002",
  process.env.NEXT_PUBLIC_LAWYERS_API_URL ?? "http://localhost:8000",
].map((u) => new URL(u).origin);

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "worker-src 'self' blob:",
  `connect-src 'self' ${[...new Set(apis)].join(" ")}${dev ? " ws:" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "microphone=(self), geolocation=(self), camera=()" },
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
};

export default nextConfig;
