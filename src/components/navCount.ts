import { isActiveMistake } from "@/lib/stats";
import { progressKey, type AppState } from "@/lib/types";

const KNOWN_ROUTES = new Set(["/", "/practice", "/mistakes", "/diagnostics", "/import"]);

export function normalizePathname(pathname: string | null | undefined): string {
  if (!pathname) return "/";
  if (pathname === "/") return "/";
  return pathname.replace(/\/+$/, "") || "/";
}

export function isKnownRoute(pathname: string | null | undefined): boolean {
  return KNOWN_ROUTES.has(normalizePathname(pathname));
}

export function dueCount(state: AppState, bankId: string, now: number): number {
  const bank = state.banks.find((item) => item.id === bankId);
  if (!bank) return 0;
  let count = 0;
  for (const question of bank.questions) {
    const record = state.progress[progressKey(bankId, question.id)];
    if (!isActiveMistake(record)) continue;
    if (record && record.nextReviewAt !== undefined && record.nextReviewAt <= now) count += 1;
  }
  return count;
}
