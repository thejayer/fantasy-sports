import type { NextConfig } from "next";

const SECURITY_HEADERS = [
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

const PORTAL_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://strictlyjayers.com https://*.strictlyjayers.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Slim Cloud Run image (apps/www/Dockerfile). Vercel ignores `standalone`
  // and keeps its own output; do not put an output override in vercel.json.
  output: "standalone",
  outputFileTracingIncludes: {
    "/people/[file]": ["./content-images/**/*"],
    "/hero-atmosphere.jpg": ["./content-images/**/*"],
  },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  serverExternalPackages: [
    "@google-cloud/storage",
    "google-auth-library",
  ],
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      {
        // Keep proxied /casino responses free to supply their own CSP.
        source: "/((?!casino(?:/|$)).*)",
        headers: [{ key: "Content-Security-Policy", value: PORTAL_CSP }],
      },
    ];
  },
};

export default nextConfig;
