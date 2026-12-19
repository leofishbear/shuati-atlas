export type PracticeMode = "sequential" | "unseen" | "random" | "focus" | "mistakes" | "drill" | "single";

export interface PracticeSession {
  mode: PracticeMode;
  ids: string[];
  index: number;
  phase: "answer" | "review" | "summary";
  selected: string[];
  blanks: string[];
  autoCorrect: boolean;
  finalCorrect: boolean;
  perBlank: boolean[];
  override?: "as-correct" | "as-wrong";
  reasons: string[];
  note: string;
  log: Array<{ id: string; correct: boolean }>;
  message: string;
  noteText: string;
}

export interface SavedSessionEntry {
  bankId: string;
  savedAt: number;
  session: PracticeSession;
}

const STORAGE_KEY = "shuati-atlas:resume:v1";

function readAll(): Record<string, SavedSessionEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Record<string, SavedSessionEntry>;
  } catch {
    return {};
  }
}

function writeAll(map: Record<string, SavedSessionEntry>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota/private-mode storage errors.
  }
}

export function loadSavedSession(bankId: string, validIds?: Set<string>): SavedSessionEntry | null {
  const entry = readAll()[bankId];
  if (!entry || !entry.session || entry.bankId !== bankId) return null;
  const session = entry.session;
  if (session.mode === "single" || session.phase === "summary") return null;
  if (!Array.isArray(session.ids) || session.ids.length === 0) return null;

  if (!validIds) return entry;

  const filteredIds = session.ids.filter((id) => validIds.has(id));
  if (filteredIds.length === 0) return null;

  const currentId = session.ids[session.index];
  let nextIndex = currentId ? filteredIds.indexOf(currentId) : -1;
  if (nextIndex < 0) nextIndex = Math.min(session.index, filteredIds.length - 1);

  return {
    ...entry,
    session: {
      ...session,
      ids: filteredIds,
      index: Math.max(0, nextIndex),
    },
  };
}

export function saveActiveSession(bankId: string, session: PracticeSession): void {
  if (session.mode === "single" || session.phase === "summary" || session.ids.length === 0) {
    clearSavedSession(bankId);
    return;
  }
  const all = readAll();
  all[bankId] = {
    bankId,
    savedAt: Date.now(),
    session: {
      ...session,
      message: "",
    },
  };
  writeAll(all);
}

export function clearSavedSession(bankId: string): void {
  const all = readAll();
  if (!(bankId in all)) return;
  delete all[bankId];
  writeAll(all);
}
