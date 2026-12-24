"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAtlas } from "./AtlasProvider";
import { ThemeToggle } from "./ThemeToggle";
import { dueCount, isKnownRoute, knowledgeDueCount, normalizePathname } from "./navCount";

const LINKS = [
  { href: "/", label: "图鉴" },
  { href: "/practice", label: "刷题" },
  { href: "/notes", label: "背诵" },
  { href: "/mistakes", label: "错题本" },
  { href: "/diagnostics", label: "诊断" },
  { href: "/import", label: "导入" },
] as const;

export function TopNav() {
  const rawPathname = usePathname();
  const pathname = normalizePathname(rawPathname);
  const useHardNav = !isKnownRoute(rawPathname);
  const atlas = useAtlas();
  const due = atlas.ready && atlas.state && atlas.activeBank ? dueCount(atlas.state, atlas.activeBank.id, atlas.now) : 0;
  const noteDue =
    atlas.ready && atlas.state && atlas.activeKnowledgeDeck
      ? knowledgeDueCount(atlas.state, atlas.activeKnowledgeDeck.id, atlas.now)
      : 0;

  return (
    <header className="top-nav">
      <div className="top-nav-inner">
        {useHardNav ? (
          <a className="brand" href="/">
            刷题图鉴
          </a>
        ) : (
          <Link className="brand" href="/">
            刷题图鉴
          </Link>
        )}

        <nav className="top-nav-links" aria-label="全站栏目">
          {LINKS.map(({ href, label }) => {
            const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
            const badge = href === "/mistakes" ? due : href === "/notes" ? noteDue : 0;
            const content = (
              <>
                {label}
                {badge > 0 ? <span className="nav-badge">{badge}</span> : null}
              </>
            );
            if (useHardNav) {
              return (
                <a key={href} className="top-nav-link" href={href}>
                  {content}
                </a>
              );
            }
            return (
              <Link key={href} className="top-nav-link" href={href} aria-current={active ? "page" : undefined}>
                {content}
              </Link>
            );
          })}
        </nav>

        <ThemeToggle />
      </div>
    </header>
  );
}
