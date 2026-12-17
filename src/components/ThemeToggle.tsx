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
    <button type="button" className="theme-toggle-btn" onClick={toggle} aria-label="在纸卷亮色和暗夜模式之间切换">
      <span className="theme-when-light">☾ 暗夜</span>
      <span className="theme-when-dark">☀ 纸卷</span>
    </button>
  );
}
