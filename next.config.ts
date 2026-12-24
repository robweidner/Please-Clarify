import type { NextConfig } from "next";
import { functionsUrl } from "./lib/cloud/functions-url";

// API runs as Supabase Edge Functions; proxy /api/<name> to them.
// lib/cloud/functions-url.ts holds the address. The server of the web app uses the same one.
const FN = functionsUrl();

const nextConfig: NextConfig = {
  async rewrites() {
    return ["grill", "answer", "status", "mcp", "recording"].map((name) => ({
      source: `/api/${name}`,
      destination: `${FN}/${name}`,
    }));
  },
  async headers() {
    return [
      { source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }] },
      {
        // Answer links carry a secret token in the query string: never leak it via Referer, caches or search engines.
        source: "/a/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        // The signed-in hub is an app shell, not a landing page.
        source: "/app",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};
export default nextConfig;
