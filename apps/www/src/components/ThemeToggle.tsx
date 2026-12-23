"use client";

export type Theme = "system" | "light" | "dark";

export const THEME_STORAGE_KEY = "sj-theme";

export const THEME_INIT_SCRIPT = `try{var m=document.cookie.match(/(?:^|; )sj-theme=([^;]*)/);var t=m?decodeURIComponent(m[1]):localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)});if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t)}}catch(e){}`;

const listeners = new Set<() => void>();

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readTheme(): Theme {
  const value = document.documentElement.getAttribute("data-theme");
  return value === "light" || value === "dark" ? value : "system";
}

export function readThemeServer(): Theme {
  return "system";
}

export function setTheme(next: Theme): void {
  const root = document.documentElement;
  if (next === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", next);
  try {
    if (next === "system") window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    /* ignore */
  }
  try {
    const shared = /(^|\.)strictlyjayers\.com$/.test(window.location.hostname)
      ? ";domain=.strictlyjayers.com"
      : "";
    document.cookie =
      next === "system"
        ? `${THEME_STORAGE_KEY}=;path=/;max-age=0;samesite=lax${shared}`
        : `${THEME_STORAGE_KEY}=${next};path=/;max-age=31536000;samesite=lax${shared}`;
  } catch {
    /* ignore */
  }
  for (const listener of listeners) listener();
}
