"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { isSideNavActive, type SideNavItem } from "@/components/SideNav";

/**
 * Mobile bottom bar for the community portal (strictlyjayers.com).
 *
 * `SideNav` is hidden at <=959px via `.sj-side-desktop-only`; this fixed
 * bottom bar uses the shared `sj-ui` `.mobile-nav` styles (hidden at >=960px)
 * so phone visitors keep one-tap access to portal rooms.
 */
export function MobileNav({ items }: { items: SideNavItem[] }) {
  const pathname = usePathname() ?? "/";
  return (
    <nav className="mobile-nav" aria-label="Portal sections">
      {items.map((item) => {
        const active = isSideNavActive(pathname, item);
        return item.external || item.anchor ? (
          <a
            key={item.label}
            href={item.href}
            rel={item.external ? "noopener noreferrer" : undefined}
          >
            {item.label}
          </a>
        ) : (
          <Link
            key={item.label}
            href={item.href}
            aria-current={active ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
