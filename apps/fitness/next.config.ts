import type { NextConfig } from "next";

const BASE_SECURITY_HEADERS = [
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

function buildCsp(scriptSrc: string): string {
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://strictlyjayers.com https://*.strictlyjayers.com",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

const NEXT_ROUTE_HEADERS = [
  ...BASE_SECURITY_HEADERS,
  { key: "Content-Security-Policy", value: buildCsp("'self' 'unsafe-inline'") },
];

const STATIC_APP_CSP = {
  key: "Content-Security-Policy",
  value: buildCsp("'self'"),
};

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  async headers() {
    const noStore = {
      key: "Cache-Control",
      value: "no-cache, no-store, must-revalidate",
    };
    return [
      { source: "/:path*", headers: NEXT_ROUTE_HEADERS },
      { source: "/", headers: [noStore, STATIC_APP_CSP] },
      { source: "/index.html", headers: [noStore, STATIC_APP_CSP] },
      { source: "/app.html", headers: [noStore, STATIC_APP_CSP] },
      { source: "/service-worker.js", headers: [noStore] },
    ];
  },
};

export default nextConfig;
