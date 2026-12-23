import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

import { sharedAuthCookies } from "@/lib/auth-cookies";

/**
 * Edge-safe Auth.js config (middleware).
 * Node-only callbacks (members-file allowlist) live in `auth.ts`.
 *
 * Same Google client + allowlist as the other SJ apps — one identity.
 * Session + callback-url cookies use Domain=.strictlyjayers.com on SJ
 * hosts; CSRF (__Host-) and PKCE stay host-only.
 */
export const authConfig = {
  providers: [Google],
  pages: {
    signIn: "/login",
    error: "/login",
  },
  trustHost: true,
  cookies: sharedAuthCookies(),
  callbacks: {
    authorized() {
      // middleware.ts owns the redirect; keep the callback permissive.
      return true;
    },
  },
} satisfies NextAuthConfig;
