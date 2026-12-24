"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAtlas } from "./AtlasProvider";
import { dueCount, isKnownRoute, knowledgeDueCount, normalizePathname } from "./navCount";

const LINKS = [
  { href: "/", label: "图鉴" },
  { href: "/practice", label: "刷题" },
  { href: "/notes", label: "背诵" },
  { href: "/mistakes", label: "错题" },
  { href: "/diagnostics", label: "诊断" },
  { href: "/import", label: "导入" },
] as const;

export function MobileBottomNav() {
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
    <nav className="bottom-nav" aria-label="手机栏目">
      {LINKS.map(({ href, label }) => {
        const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
        const badge = href === "/mistakes" ? due : href === "/notes" ? noteDue : 0;
        const content = (
          <>
            <span>{label}</span>
            {badge > 0 ? <small className="nav-badge">{badge}</small> : null}
          </>
        );
        if (useHardNav) {
          return (
            <a key={href} href={href} className="bottom-link">
              {content}
            </a>
          );
        }
        return (
          <Link key={href} href={href} className="bottom-link" aria-current={active ? "page" : undefined}>
            {content}
          </Link>
        );
      })}
    </nav>
  );
}
