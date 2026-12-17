"use client";

import { THEME_KEY } from "@/lib/types";

export function ThemeToggle() {
  function toggle() {
    const dark = document.documentElement.dataset.theme === "dark";
    if (dark) delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = "dark";
    try {
      window.localStorage.setItem(THEME_KEY, dark ? "light" : "dark");
    } catch {
      // Theme still switches for this page view.
    }
  }

  return (
    <button type="button" className="theme-toggle-btn" onClick={toggle} aria-label="在亮色和暗色模式之间切换">
      <span className="theme-when-light">
        <svg className="theme-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
        </svg>
        <span>暗色</span>
      </span>
      <span className="theme-when-dark">
        <svg className="theme-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" />
        </svg>
        <span>亮色</span>
      </span>
    </button>
  );
}
