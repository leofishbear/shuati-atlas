import { createHistologyKnowledgeDeck, HISTOLOGY_DECK_ID } from "./sampleKnowledge";
import { applyGrade, type GradeInput } from "./srs";
import {
  DAY_MS,
  emptyKnowledgeProgress,
  emptyProgress,
  KNOWLEDGE_LADDER_DAYS,
  knowledgeKey,
  progressKey,
  STATE_VERSION,
  uid,
  type AppState,
  type AttemptRecord,
  type Bank,
  type KnowledgeDeck,
  type KnowledgeGrade,
  type KnowledgePoint,
  type KnowledgeProgress,
  type MasteryThreshold,
  type Question,
  type QuestionProgress,
} from "./types";

function isBundledSample(bank: { id: string; sample?: boolean }): boolean {
  return bank.sample === true || bank.id === "sample-public-health" || bank.id === "sample-general";
}

export function createInitialState(now = Date.now()): AppState {
  const histologyDeck = createHistologyKnowledgeDeck(now);
  return {
    version: STATE_VERSION,
    revision: 0,
    banks: [],
    progress: {},
    knowledgeDecks: [histologyDeck],
    knowledgeProgress: {},
    settings: { masteryThreshold: 2, activeBankId: "", activeKnowledgeDeckId: histologyDeck.id },
    customReasonTags: [],
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function sanitizeQuestion(value: unknown): Question | null {
  const obj = asRecord(value);
  if (!obj) return null;
  const type = obj.type;
  if (type !== "single" && type !== "multiple" && type !== "blank") return null;
  const stem = asString(obj.stem).trim();
  const id = asString(obj.id).trim();
  if (!stem || !id) return null;
  const options = asStringList(obj.options);
  const answer = asStringList(obj.answer);
  const accepts = Array.isArray(obj.accepts)
    ? obj.accepts
        .filter((item) => Array.isArray(item))
        .map((item) => item.filter((syn): syn is string => typeof syn === "string"))
    : undefined;
  const distractors = asRecord(obj.distractors);
  const cleanDistractors: Record<string, string> = {};
  if (distractors) {
    for (const [key, note] of Object.entries(distractors)) {
      if (typeof note === "string" && note.trim()) cleanDistractors[key.toUpperCase()] = note;
    }
  }
  return {
    id,
    type,
    stem,
    options,
    answer,
    accepts,
    explanation: asString(obj.explanation),
    chapter: asString(obj.chapter),
    tags: asStringList(obj.tags),
    distractors: Object.keys(cleanDistractors).length > 0 ? cleanDistractors : undefined,
  };
}

function sanitizeProgress(value: unknown): QuestionProgress | null {
  const obj = asRecord(value);
  if (!obj) return null;
  const base = emptyProgress();
  const history = Array.isArray(obj.history)
    ? obj.history
        .map((item) => {
          const record = asRecord(item);
          if (!record || typeof record.at !== "number") return null;
          const override: AttemptRecord["override"] =
            record.override === "as-correct" || record.override === "as-wrong" ? record.override : undefined;
          const attempt: AttemptRecord = {
            at: record.at,
            correct: record.correct === true,
            selected: asStringList(record.selected),
            blanks: asStringList(record.blanks),
            override,
          };
          return attempt;
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .slice(-40)
    : [];
  const wrongOptions: Record<string, number> = {};
  const rawWrong = asRecord(obj.wrongOptions);
  if (rawWrong) {
    for (const [key, count] of Object.entries(rawWrong)) {
      if (typeof count === "number" && Number.isFinite(count)) wrongOptions[key] = count;
    }
  }
  return {
    ...base,
    attempts: typeof obj.attempts === "number" ? obj.attempts : history.length,
    correctCount: typeof obj.correctCount === "number" ? obj.correctCount : history.filter((item) => item.correct).length,
    errorCount: typeof obj.errorCount === "number" ? obj.errorCount : history.filter((item) => !item.correct).length,
    streak: typeof obj.streak === "number" ? obj.streak : 0,
    lastAttemptAt: typeof obj.lastAttemptAt === "number" ? obj.lastAttemptAt : undefined,
    lastErrorAt: typeof obj.lastErrorAt === "number" ? obj.lastErrorAt : undefined,
    nextReviewAt: typeof obj.nextReviewAt === "number" ? obj.nextReviewAt : undefined,
    mastered: obj.mastered === true,
    masteredAt: typeof obj.masteredAt === "number" ? obj.masteredAt : undefined,
    starred: obj.starred === true ? true : undefined,
    wrongOptions,
    wrongBlanks: asStringList(obj.wrongBlanks).slice(-24),
    errorReasons: asStringList(obj.errorReasons),
    note: asString(obj.note),
    history,
  };
}

function sanitizeKnowledgeItem(value: unknown): KnowledgePoint | null {
  const obj = asRecord(value);
  if (!obj) return null;
  const id = asString(obj.id).trim();
  const title = asString(obj.title).trim();
  const content = asString(obj.content).trim();
  if (!id || (!title && !content)) return null;
  const tip = asString(obj.tip).trim() || undefined;
  return {
    id,
    title: title || content.slice(0, 28),
    content: content || title,
    chapter: asString(obj.chapter).trim(),
    tags: asStringList(obj.tags),
    tip,
  };
}

function sanitizeKnowledgeProgress(value: unknown): KnowledgeProgress | null {
  const obj = asRecord(value);
  if (!obj) return null;
  const base = emptyKnowledgeProgress();
  return {
    ...base,
    reviews: typeof obj.reviews === "number" && Number.isFinite(obj.reviews) ? obj.reviews : 0,
    streak: typeof obj.streak === "number" && Number.isFinite(obj.streak) ? obj.streak : 0,
    lapses: typeof obj.lapses === "number" && Number.isFinite(obj.lapses) ? obj.lapses : 0,
    level: typeof obj.level === "number" && Number.isFinite(obj.level) ? Math.max(0, Math.min(5, obj.level)) : 0,
    lastReviewAt: typeof obj.lastReviewAt === "number" ? obj.lastReviewAt : undefined,
    nextReviewAt: typeof obj.nextReviewAt === "number" ? obj.nextReviewAt : undefined,
    starred: obj.starred === true ? true : undefined,
    note: asString(obj.note),
  };
}

export function sanitizeState(raw: unknown): AppState | null {
  const obj = asRecord(raw);
  if (!obj || !Array.isArray(obj.banks)) return null;
  const banks: Bank[] = [];
  for (const item of obj.banks) {
    const bank = asRecord(item);
    if (!bank) continue;
    const id = asString(bank.id).trim();
    const name = asString(bank.name).trim();
    if (!id || !name) continue;
    const questions = Array.isArray(bank.questions)
      ? bank.questions.map(sanitizeQuestion).filter((question): question is Question => question !== null)
      : [];
    banks.push({
      id,
      name,
      description: asString(bank.description),
      sample: bank.sample === true,
      createdAt: typeof bank.createdAt === "number" ? bank.createdAt : Date.now(),
      updatedAt: typeof bank.updatedAt === "number" ? bank.updatedAt : Date.now(),
      questions,
    });
  }
  const ownBanks = banks.filter((bank) => !isBundledSample(bank));
  const ownIds = new Set(ownBanks.map((bank) => bank.id));
  const progress: Record<string, QuestionProgress> = {};
  const rawProgress = asRecord(obj.progress);
  if (rawProgress) {
    for (const [key, value] of Object.entries(rawProgress)) {
      const bankId = key.slice(0, key.indexOf(":"));
      if (!ownIds.has(bankId)) continue;
      const record = sanitizeProgress(value);
      if (record) progress[key] = record;
    }
  }
  const knowledgeDecks: KnowledgeDeck[] = [];
  if (Array.isArray(obj.knowledgeDecks)) {
    for (const item of obj.knowledgeDecks) {
      const deck = asRecord(item);
      if (!deck) continue;
      const id = asString(deck.id).trim();
      const name = asString(deck.name).trim();
      if (!id || !name) continue;
      const items = Array.isArray(deck.items)
        ? deck.items.map(sanitizeKnowledgeItem).filter((kp): kp is KnowledgePoint => kp !== null)
        : [];
      knowledgeDecks.push({
        id,
        name,
        description: asString(deck.description),
        createdAt: typeof deck.createdAt === "number" ? deck.createdAt : Date.now(),
        updatedAt: typeof deck.updatedAt === "number" ? deck.updatedAt : Date.now(),
        items,
      });
    }
  }
  const knowledgeProgress: Record<string, KnowledgeProgress> = {};
  const rawKProgress = asRecord(obj.knowledgeProgress);
  if (rawKProgress) {
    for (const [key, value] of Object.entries(rawKProgress)) {
      const record = sanitizeKnowledgeProgress(value);
      if (record) knowledgeProgress[key] = record;
    }
  }
  const settings = asRecord(obj.settings);
  const threshold = settings?.masteryThreshold === 3 ? 3 : 2;
  const requested = asString(settings?.activeBankId);
  const activeBankId = ownBanks.some((bank) => bank.id === requested) ? requested : (ownBanks[0]?.id ?? "");
  if (!knowledgeDecks.some((d) => d.id === HISTOLOGY_DECK_ID)) {
    knowledgeDecks.unshift(createHistologyKnowledgeDeck(Date.now()));
  }
  const requestedDeck = asString(settings?.activeKnowledgeDeckId);
  const activeKnowledgeDeckId = knowledgeDecks.some((d) => d.id === requestedDeck)
    ? requestedDeck
    : HISTOLOGY_DECK_ID;
  return {
    version: STATE_VERSION,
    revision: typeof obj.revision === "number" && Number.isFinite(obj.revision) ? obj.revision : 0,
    banks: ownBanks,
    progress,
    knowledgeDecks,
    knowledgeProgress,
    settings: { masteryThreshold: threshold, activeBankId, activeKnowledgeDeckId },
    customReasonTags: asStringList(obj.customReasonTags),
  };
}

function touchBank(bank: Bank, now: number, questions: Question[]): Bank {
  return { ...bank, questions, updatedAt: now };
}

export function setActiveBank(state: AppState, bankId: string): AppState {
  if (!state.banks.some((bank) => bank.id === bankId)) return state;
  return { ...state, settings: { ...state.settings, activeBankId: bankId } };
}

export function createBank(state: AppState, name: string, now: number, id = uid("bank")): AppState {
  const trimmed = name.trim() || "未命名题库";
  const bank: Bank = {
    id,
    name: trimmed,
    description: "",
    sample: false,
    createdAt: now,
    updatedAt: now,
    questions: [],
  };
  return { ...state, banks: [...state.banks, bank], settings: { ...state.settings, activeBankId: bank.id } };
}

export function renameBank(state: AppState, bankId: string, name: string, now: number): AppState {
  const trimmed = name.trim();
  if (!trimmed) return state;
  return {
    ...state,
    banks: state.banks.map((bank) => (bank.id === bankId ? { ...bank, name: trimmed, updatedAt: now } : bank)),
  };
}

export function deleteBank(state: AppState, bankId: string): AppState {
  const banks = state.banks.filter((bank) => bank.id !== bankId);
  const progress: Record<string, QuestionProgress> = {};
  for (const [key, record] of Object.entries(state.progress)) {
    if (!key.startsWith(`${bankId}:`)) progress[key] = record;
  }
  const activeBankId =
    state.settings.activeBankId === bankId ? (banks[0]?.id ?? "") : state.settings.activeBankId;
  return { ...state, banks, progress, settings: { ...state.settings, activeBankId } };
}

export function upsertQuestion(state: AppState, bankId: string, question: Question, now: number): AppState {
  return {
    ...state,
    banks: state.banks.map((bank) => {
      if (bank.id !== bankId) return bank;
      const index = bank.questions.findIndex((item) => item.id === question.id);
      const questions = [...bank.questions];
      if (index >= 0) questions[index] = question;
      else questions.push(question);
      return touchBank(bank, now, questions);
    }),
  };
}

export function deleteQuestion(state: AppState, bankId: string, questionId: string, now: number): AppState {
  const key = progressKey(bankId, questionId);
  const progress = { ...state.progress };
  delete progress[key];
  return {
    ...state,
    progress,
    banks: state.banks.map((bank) =>
      bank.id === bankId
        ? touchBank(
            bank,
            now,
            bank.questions.filter((question) => question.id !== questionId),
          )
        : bank,
    ),
  };
}

export function importQuestions(state: AppState, bankId: string, questions: Question[], now: number): AppState {
  return {
    ...state,
    banks: state.banks.map((bank) =>
      bank.id === bankId ? touchBank(bank, now, [...bank.questions, ...questions]) : bank,
    ),
  };
}

export interface ReviewCommit {
  bankId: string;
  questionId: string;
  correct: boolean;
  selected: string[];
  blanks: string[];
  correctLetters: string[];
  override?: GradeInput["override"];
  reasons: string[];
  note: string;
  now: number;
}

export function commitReview(state: AppState, input: ReviewCommit): AppState {
  const key = progressKey(input.bankId, input.questionId);
  const graded = applyGrade(state.progress[key], {
    correct: input.correct,
    selected: input.selected,
    blanks: input.blanks,
    correctLetters: input.correctLetters,
    now: input.now,
    threshold: state.settings.masteryThreshold,
    override: input.override,
  });
  const reasons = [...new Set(input.reasons.map((reason) => reason.trim()).filter(Boolean))];
  const custom = new Set(state.customReasonTags);
  for (const reason of reasons) custom.add(reason);
  return {
    ...state,
    customReasonTags: [...custom],
    progress: {
      ...state.progress,
      [key]: {
        ...graded,
        errorReasons: input.correct ? graded.errorReasons : reasons.length > 0 ? reasons : graded.errorReasons,
        note: input.note.trim(),
        starred: state.progress[key]?.starred,
      },
    },
  };
}

export function updateMistakeMeta(
  state: AppState,
  bankId: string,
  questionId: string,
  patch: { reasons?: string[]; note?: string },
): AppState {
  const key = progressKey(bankId, questionId);
  const current = state.progress[key] ?? emptyProgress();
  const reasons = patch.reasons
    ? [...new Set(patch.reasons.map((reason) => reason.trim()).filter(Boolean))]
    : current.errorReasons;
  return {
    ...state,
    customReasonTags: [...new Set([...state.customReasonTags, ...reasons])],
    progress: {
      ...state.progress,
      [key]: { ...current, errorReasons: reasons, note: patch.note !== undefined ? patch.note : current.note },
    },
  };
}

export function toggleStar(state: AppState, bankId: string, questionId: string): AppState {
  const key = progressKey(bankId, questionId);
  const current = state.progress[key] ?? emptyProgress();
  return {
    ...state,
    progress: {
      ...state.progress,
      [key]: { ...current, starred: current.starred ? undefined : true },
    },
  };
}

export function setMasteryThreshold(state: AppState, threshold: MasteryThreshold, now: number): AppState {
  const progress: Record<string, QuestionProgress> = {};
  for (const [key, record] of Object.entries(state.progress)) {
    if (record.attempts === 0) {
      progress[key] = record;
      continue;
    }
    const mastered = record.streak >= threshold;
    progress[key] = {
      ...record,
      mastered,
      masteredAt: mastered ? (record.masteredAt ?? now) : undefined,
      nextReviewAt: mastered ? undefined : record.errorCount > 0 ? (record.nextReviewAt ?? now) : undefined,
    };
  }
  return { ...state, progress, settings: { ...state.settings, masteryThreshold: threshold } };
}

export function replaceState(next: AppState): AppState {
  return next;
}

export function mergeBackup(state: AppState, incoming: AppState, now: number): AppState {
  const banks = [...state.banks];
  for (const bank of incoming.banks) {
    const index = banks.findIndex((item) => item.id === bank.id);
    if (index < 0) {
      banks.push(bank);
      continue;
    }
    const current = banks[index]!;
    const questions = [...current.questions];
    for (const question of bank.questions) {
      const at = questions.findIndex((item) => item.id === question.id);
      if (at >= 0) questions[at] = question;
      else questions.push(question);
    }
    banks[index] = { ...current, name: bank.name, description: bank.description, questions, updatedAt: now };
  }
  const knowledgeDecks = mergeKnowledgeDecks(state.knowledgeDecks ?? [], incoming.knowledgeDecks ?? [], now);
  const knowledgeProgress = mergeKnowledgeProgressMap(state.knowledgeProgress ?? {}, incoming.knowledgeProgress ?? {});
  return {
    version: STATE_VERSION,
    revision: state.revision,
    banks,
    progress: { ...state.progress, ...incoming.progress },
    knowledgeDecks,
    knowledgeProgress,
    settings: {
      masteryThreshold: incoming.settings.masteryThreshold,
      activeBankId: state.banks.some((bank) => bank.id === state.settings.activeBankId)
        ? state.settings.activeBankId
        : incoming.settings.activeBankId,
      activeKnowledgeDeckId: knowledgeDecks.some((d) => d.id === state.settings.activeKnowledgeDeckId)
        ? state.settings.activeKnowledgeDeckId
        : (incoming.settings.activeKnowledgeDeckId ?? knowledgeDecks[0]?.id),
    },
    customReasonTags: [...new Set([...state.customReasonTags, ...incoming.customReasonTags])],
  };
}

function mergeProgressRecord(localRec: QuestionProgress, remoteRec: QuestionProgress): QuestionProgress {
  const localTime = localRec.lastAttemptAt ?? 0;
  const remoteTime = remoteRec.lastAttemptAt ?? 0;
  const remoteWins = remoteTime > localTime || (remoteTime === localTime && remoteRec.attempts > localRec.attempts);
  const winner = remoteWins ? remoteRec : localRec;
  const loser = remoteWins ? localRec : remoteRec;
  const starred =
    localTime === 0 && remoteTime === 0
      ? localRec.starred || remoteRec.starred
        ? true
        : undefined
      : winner.starred;
  return {
    ...winner,
    note: winner.note || loser.note,
    starred,
  };
}

export function mergeCloudState(local: AppState, remote: AppState, now: number): AppState {
  const banks = [...local.banks];
  for (const remoteBank of remote.banks) {
    const index = banks.findIndex((item) => item.id === remoteBank.id);
    if (index < 0) {
      banks.push(remoteBank);
      continue;
    }
    const localBank = banks[index]!;
    const remoteNewer = remoteBank.updatedAt > localBank.updatedAt;
    const primary = remoteNewer ? remoteBank : localBank;
    const secondary = remoteNewer ? localBank : remoteBank;
    const questions = [...primary.questions];
    for (const question of secondary.questions) {
      if (!questions.some((item) => item.id === question.id)) {
        questions.push(question);
      }
    }
    banks[index] = {
      ...primary,
      questions,
      updatedAt: Math.max(localBank.updatedAt, remoteBank.updatedAt, now),
    };
  }

  const progress: Record<string, QuestionProgress> = { ...local.progress };
  for (const [key, remoteRec] of Object.entries(remote.progress)) {
    const localRec = progress[key];
    progress[key] = localRec ? mergeProgressRecord(localRec, remoteRec) : remoteRec;
  }

  const knowledgeDecks = mergeKnowledgeDecks(local.knowledgeDecks ?? [], remote.knowledgeDecks ?? [], now);
  const knowledgeProgress = mergeKnowledgeProgressMap(local.knowledgeProgress ?? {}, remote.knowledgeProgress ?? {});
  return {
    version: STATE_VERSION,
    revision: local.revision,
    banks,
    progress,
    knowledgeDecks,
    knowledgeProgress,
    settings: {
      masteryThreshold: local.settings.masteryThreshold,
      activeBankId: banks.some((bank) => bank.id === local.settings.activeBankId)
        ? local.settings.activeBankId
        : remote.settings.activeBankId,
      activeKnowledgeDeckId: knowledgeDecks.some((d) => d.id === local.settings.activeKnowledgeDeckId)
        ? local.settings.activeKnowledgeDeckId
        : (remote.settings.activeKnowledgeDeckId ?? knowledgeDecks[0]?.id),
    },
    customReasonTags: [...new Set([...local.customReasonTags, ...remote.customReasonTags])],
  };
}

function mergeKnowledgeDecks(localDecks: KnowledgeDeck[], remoteDecks: KnowledgeDeck[], now: number): KnowledgeDeck[] {
  const decks = [...localDecks];
  for (const remoteDeck of remoteDecks) {
    const index = decks.findIndex((d) => d.id === remoteDeck.id);
    if (index < 0) {
      decks.push(remoteDeck);
      continue;
    }
    const localDeck = decks[index]!;
    const remoteNewer = remoteDeck.updatedAt > localDeck.updatedAt;
    const primary = remoteNewer ? remoteDeck : localDeck;
    const secondary = remoteNewer ? localDeck : remoteDeck;
    const items = [...primary.items];
    for (const item of secondary.items) {
      if (!items.some((existing) => existing.id === item.id)) {
        items.push(item);
      }
    }
    decks[index] = {
      ...primary,
      items,
      updatedAt: Math.max(localDeck.updatedAt, remoteDeck.updatedAt, now),
    };
  }
  return decks;
}

function mergeKnowledgeProgressMap(
  localMap: Record<string, KnowledgeProgress>,
  remoteMap: Record<string, KnowledgeProgress>,
): Record<string, KnowledgeProgress> {
  const result: Record<string, KnowledgeProgress> = { ...localMap };
  for (const [key, remoteRec] of Object.entries(remoteMap)) {
    const localRec = result[key];
    if (!localRec) {
      result[key] = remoteRec;
      continue;
    }
    const localTime = localRec.lastReviewAt ?? 0;
    const remoteTime = remoteRec.lastReviewAt ?? 0;
    const remoteWins = remoteTime > localTime || (remoteTime === localTime && remoteRec.reviews > localRec.reviews);
    const winner = remoteWins ? remoteRec : localRec;
    const loser = remoteWins ? localRec : remoteRec;
    const starred =
      localTime === 0 && remoteTime === 0
        ? localRec.starred || remoteRec.starred
          ? true
          : undefined
        : winner.starred;
    result[key] = {
      ...winner,
      note: winner.note || loser.note,
      starred,
    };
  }
  return result;
}

export function setActiveKnowledgeDeck(state: AppState, deckId: string): AppState {
  if (!state.knowledgeDecks.some((d) => d.id === deckId)) return state;
  return { ...state, settings: { ...state.settings, activeKnowledgeDeckId: deckId } };
}

export function createKnowledgeDeck(state: AppState, name: string, now: number, id = uid("kdeck")): AppState {
  const trimmed = name.trim() || "未命名资料库";
  const deck: KnowledgeDeck = {
    id,
    name: trimmed,
    description: "",
    createdAt: now,
    updatedAt: now,
    items: [],
  };
  return {
    ...state,
    knowledgeDecks: [...state.knowledgeDecks, deck],
    settings: { ...state.settings, activeKnowledgeDeckId: deck.id },
  };
}

export function renameKnowledgeDeck(state: AppState, deckId: string, name: string, now: number): AppState {
  const trimmed = name.trim();
  if (!trimmed) return state;
  return {
    ...state,
    knowledgeDecks: state.knowledgeDecks.map((deck) =>
      deck.id === deckId ? { ...deck, name: trimmed, updatedAt: now } : deck,
    ),
  };
}

export function deleteKnowledgeDeck(state: AppState, deckId: string): AppState {
  const knowledgeDecks = state.knowledgeDecks.filter((d) => d.id !== deckId);
  const knowledgeProgress: Record<string, KnowledgeProgress> = {};
  for (const [key, rec] of Object.entries(state.knowledgeProgress)) {
    if (!key.startsWith(`${deckId}:`)) knowledgeProgress[key] = rec;
  }
  const activeKnowledgeDeckId =
    state.settings.activeKnowledgeDeckId === deckId
      ? (knowledgeDecks[0]?.id ?? undefined)
      : state.settings.activeKnowledgeDeckId;
  return {
    ...state,
    knowledgeDecks,
    knowledgeProgress,
    settings: { ...state.settings, activeKnowledgeDeckId },
  };
}

export function importKnowledgeItems(state: AppState, deckId: string, items: KnowledgePoint[], now: number): AppState {
  return {
    ...state,
    knowledgeDecks: state.knowledgeDecks.map((deck) =>
      deck.id === deckId ? { ...deck, items: [...deck.items, ...items], updatedAt: now } : deck,
    ),
  };
}

export function upsertKnowledgeItem(state: AppState, deckId: string, item: KnowledgePoint, now: number): AppState {
  return {
    ...state,
    knowledgeDecks: state.knowledgeDecks.map((deck) => {
      if (deck.id !== deckId) return deck;
      const exists = deck.items.some((existing) => existing.id === item.id);
      const nextItems = exists
        ? deck.items.map((existing) => (existing.id === item.id ? item : existing))
        : [...deck.items, item];
      return { ...deck, items: nextItems, updatedAt: now };
    }),
  };
}

export function deleteKnowledgeItem(state: AppState, deckId: string, itemId: string, now: number): AppState {
  const key = knowledgeKey(deckId, itemId);
  const nextProgress = { ...state.knowledgeProgress };
  delete nextProgress[key];
  return {
    ...state,
    knowledgeDecks: state.knowledgeDecks.map((deck) =>
      deck.id === deckId
        ? { ...deck, items: deck.items.filter((item) => item.id !== itemId), updatedAt: now }
        : deck,
    ),
    knowledgeProgress: nextProgress,
  };
}

export function reviewKnowledgeItem(
  state: AppState,
  deckId: string,
  itemId: string,
  grade: KnowledgeGrade,
  now: number,
): AppState {
  const key = knowledgeKey(deckId, itemId);
  const current = state.knowledgeProgress[key] ?? emptyKnowledgeProgress();
  let nextLevel = current.level;
  let nextStreak = current.streak;
  let nextLapses = current.lapses;
  let nextReviewAt = now;

  if (grade === "again") {
    nextLevel = 0;
    nextStreak = 0;
    nextLapses = current.lapses + 1;
    nextReviewAt = now;
  } else if (grade === "hard") {
    nextLevel = Math.max(0, current.level);
    nextStreak = current.streak + 1;
    nextReviewAt = now + DAY_MS;
  } else {
    const days = KNOWLEDGE_LADDER_DAYS[Math.min(current.level, KNOWLEDGE_LADDER_DAYS.length - 1)] ?? 30;
    nextLevel = Math.min(KNOWLEDGE_LADDER_DAYS.length - 1, current.level + 1);
    nextStreak = current.streak + 1;
    nextReviewAt = now + days * DAY_MS;
  }

  return {
    ...state,
    knowledgeProgress: {
      ...state.knowledgeProgress,
      [key]: {
        ...current,
        reviews: current.reviews + 1,
        streak: nextStreak,
        lapses: nextLapses,
        level: nextLevel,
        lastReviewAt: now,
        nextReviewAt,
      },
    },
  };
}

export function toggleKnowledgeStar(state: AppState, deckId: string, itemId: string): AppState {
  const key = knowledgeKey(deckId, itemId);
  const current = state.knowledgeProgress[key] ?? emptyKnowledgeProgress();
  return {
    ...state,
    knowledgeProgress: {
      ...state.knowledgeProgress,
      [key]: { ...current, starred: current.starred ? undefined : true },
    },
  };
}

export function updateKnowledgeNote(state: AppState, deckId: string, itemId: string, note: string): AppState {
  const key = knowledgeKey(deckId, itemId);
  const current = state.knowledgeProgress[key] ?? emptyKnowledgeProgress();
  return {
    ...state,
    knowledgeProgress: {
      ...state.knowledgeProgress,
      [key]: { ...current, note },
    },
  };
}
