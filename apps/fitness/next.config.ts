import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  async headers() {
    const noStore = [
      {
        key: "Cache-Control",
        value: "no-cache, no-store, must-revalidate",
      },
    ];
    return [
      { source: "/", headers: noStore },
      { source: "/index.html", headers: noStore },
      { source: "/app.html", headers: noStore },
      { source: "/service-worker.js", headers: noStore },
    ];
  },
};

export default nextConfig;
