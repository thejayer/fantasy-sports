"use client";

import { useEffect, useState } from "react";

type SessionUser = { name?: string | null; email?: string | null; image?: string | null };

/** Theme before paint, shared with www /profile (cookie on *.strictlyjayers.com). */
export const SHARED_THEME_INIT_SCRIPT = `try{var m=document.cookie.match(/(?:^|; )sj-theme=([^;]*)/);var t=m&&decodeURIComponent(m[1]);if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t)}document.documentElement.style.setProperty("--color-accent","#ec3013")}catch(e){}`;

/**
 * Sidebar footer profile row (avatar + name). Every app links to the one
 * profile page on www (`{www}/profile`).
 */
export function SideProfile({
  profileUrl,
  initialUser = null,
}: {
  /** The one profile page on www (`{www}/profile`). */
  profileUrl: string;
  /** Server-known user; when omitted the row asks /api/auth/session. */
  initialUser?: SessionUser | null;
}) {
  const [user, setUser] = useState<SessionUser | null>(initialUser);

  useEffect(() => {
    if (initialUser) return;
    let alive = true;
    fetch("/api/auth/session", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { user?: SessionUser } | null) => {
        if (alive && data?.user) setUser(data.user);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [initialUser]);

  const label = user?.name || user?.email || "Profile";
  const initials = (user?.name || user?.email || "")
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  const image = user?.image && /^https:\/\//i.test(user.image) ? user.image : null;

  return (
    <a
      className="sj-side-item sj-side-profile"
      href={profileUrl}
      title="Profile"
      rel="noopener noreferrer"
    >
      <span className="sj-side-avatar" aria-hidden>
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" width={24} height={24} referrerPolicy="no-referrer" />
        ) : (
          initials || "SJ"
        )}
      </span>
      <span className="sj-side-profile-label">{label}</span>
    </a>
  );
}
