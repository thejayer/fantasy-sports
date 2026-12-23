"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { scrollXShowsFade } from "@/lib/scroll-x";

/** Horizontal scroller that sets data-overflow for the sj-ui right-edge fade. */
export function ScrollX({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const sync = () => {
      el.dataset.overflow = scrollXShowsFade(
        el.scrollWidth,
        el.clientWidth,
        el.scrollLeft,
      )
        ? "true"
        : "false";
    };

    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    for (const child of el.children) {
      if (child instanceof Element) ro.observe(child);
    }
    el.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, []);

  return (
    <div
      ref={ref}
      className={["sj-scroll-x", className].filter(Boolean).join(" ")}
    >
      {children}
    </div>
  );
}
