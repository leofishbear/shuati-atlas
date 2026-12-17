"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { normalizePathname } from "./navCount";

export function RouteProgress() {
  const pathname = normalizePathname(usePathname());
  const [phase, setPhase] = useState<"idle" | "loading" | "done">("idle");
  const prevPathRef = useRef(pathname);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    function clearTimer() {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }

    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      let nextUrl: URL;
      try {
        nextUrl = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (nextUrl.origin !== window.location.origin) return;
      const nextPath = normalizePathname(nextUrl.pathname);
      const currentPath = normalizePathname(window.location.pathname);
      if (nextPath === currentPath) return;

      clearTimer();
      setPhase("loading");
      timerRef.current = window.setTimeout(() => {
        setPhase("idle");
        timerRef.current = null;
      }, 6000);
    }

    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      clearTimer();
    };
  }, []);

  useEffect(() => {
    if (prevPathRef.current === pathname) return;
    prevPathRef.current = pathname;
    if (phase === "idle") return;

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPhase("done");
    timerRef.current = window.setTimeout(() => {
      setPhase("idle");
      timerRef.current = null;
    }, 240);
  }, [pathname, phase]);

  return <div className={`route-progress is-${phase}`} aria-hidden="true" />;
}
