import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/login", "/signed-out"],
      disallow: ["/", "/bets", "/casino", "/profile"],
    },
  };
}
