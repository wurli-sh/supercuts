import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

/** pnpm workspace root: web/node_modules links into its store. `vercel build` otherwise pins the root to web/. */
const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const isDev = process.env.NODE_ENV !== "production";

/** Static landing and a server-rendered explorer: the browser only talks to this origin. */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  turbopack: { root: workspaceRoot },
  outputFileTracingRoot: workspaceRoot,
  reactStrictMode: true,
  typedRoutes: true,
  poweredByHeader: false,
  // The root AGENTS.md also covers web/.
  agentRules: false,
  images: { remotePatterns: [] },
  async redirects() {
    return [
      { source: "/ko", destination: "/", permanent: true },
      { source: "/ko/docs", destination: "/docs", permanent: true },
      { source: "/ko/explorer", destination: "/explorer", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
