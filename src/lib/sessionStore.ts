export type PracticeMode = "sequential" | "unseen" | "starred" | "random" | "focus" | "mistakes" | "drill" | "custom" | "single";

export interface AnswerSnapshot {
  selected: string[];
  blanks: string[];
  autoCorrect: boolean;
  finalCorrect: boolean;
  perBlank: boolean[];
  override?: "as-correct" | "as-wrong";
  reasons: string[];
  note: string;
  committed: boolean;
}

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
  answers?: Record<string, AnswerSnapshot>;
  optionOrders?: Record<string, number[]>;
  message: string;
  noteText: string;
}

export interface SavedSessionEntry {
  bankId: string;
  savedAt: number;
  session: PracticeSession;
}

interface CustomQueueEntry {
  bankId: string;
  ids: string[];
  note: string;
  createdAt: number;
}

const STORAGE_KEY = "shuati-atlas:resume:v1";
const INSTANT_SINGLE_KEY = "shuati-atlas:instant-single:v1";
const SHUFFLE_OPTIONS_KEY = "shuati-atlas:shuffle-options:v1";
const CUSTOM_QUEUE_KEY = "shuati-atlas:custom-queue:v1";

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
      answers: session.answers ?? {},
      optionOrders: session.optionOrders ?? {},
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

export function loadInstantSingle(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(INSTANT_SINGLE_KEY);
    if (raw === "0") return false;
    return true;
  } catch {
    return true;
  }
}

export function saveInstantSingle(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(INSTANT_SINGLE_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage errors.
  }
}

export function loadShuffleOptions(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SHUFFLE_OPTIONS_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveShuffleOptions(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SHUFFLE_OPTIONS_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage errors.
  }
}

export function saveCustomQueue(bankId: string, ids: string[], note: string): void {
  if (typeof window === "undefined") return;
  try {
    const entry: CustomQueueEntry = { bankId, ids, note, createdAt: Date.now() };
    window.localStorage.setItem(CUSTOM_QUEUE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage errors.
  }
}

export function loadCustomQueue(bankId: string): { ids: string[]; note: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CUSTOM_QUEUE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CustomQueueEntry>;
    if (parsed.bankId !== bankId || !Array.isArray(parsed.ids) || parsed.ids.length === 0) return null;
    return { ids: parsed.ids, note: typeof parsed.note === "string" ? parsed.note : "" };
  } catch {
    return null;
  }
}
