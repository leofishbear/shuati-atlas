"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAtlas } from "./AtlasProvider";
import { ThemeToggle } from "./ThemeToggle";
import { dueCount } from "./navCount";

const LINKS = [
  { href: "/", label: "图鉴" },
  { href: "/practice", label: "刷题" },
  { href: "/mistakes", label: "错题本" },
  { href: "/diagnostics", label: "诊断" },
  { href: "/import", label: "导入" },
] as const;

export function TopNav() {
  const pathname = usePathname() || "/";
  const atlas = useAtlas();
  const due = atlas.ready && atlas.state && atlas.activeBank ? dueCount(atlas.state, atlas.activeBank.id, atlas.now) : 0;

  return (
    <nav className="top-nav" aria-label="全站栏目">
      <div className="top-nav-inner">
        {LINKS.map(({ href, label }) => {
          const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link key={href} className="top-nav-link" href={href} aria-current={active ? "page" : undefined}>
              {label}
              {href === "/mistakes" && due > 0 ? <span className="nav-badge">{due}</span> : null}
            </Link>
          );
        })}
        <ThemeToggle />
      </div>
    </nav>
  );
}
