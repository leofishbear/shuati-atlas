import { freshSampleBanks, SAMPLE_TEMPLATES, cloneQuestion } from "./sampleBanks";
import { applyGrade, type GradeInput } from "./srs";
import {
  emptyProgress,
  progressKey,
  STATE_VERSION,
  uid,
  type AppState,
  type AttemptRecord,
  type Bank,
  type MasteryThreshold,
  type Question,
  type QuestionProgress,
} from "./types";

export function createInitialState(now = Date.now()): AppState {
  const banks = freshSampleBanks(now);
  return {
    version: STATE_VERSION,
    revision: 0,
    banks,
    progress: {},
    settings: { masteryThreshold: 2, activeBankId: banks[0]?.id ?? "" },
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
    wrongOptions,
    wrongBlanks: asStringList(obj.wrongBlanks).slice(-24),
    errorReasons: asStringList(obj.errorReasons),
    note: asString(obj.note),
    history,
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
  if (banks.length === 0) return null;
  const progress: Record<string, QuestionProgress> = {};
  const rawProgress = asRecord(obj.progress);
  if (rawProgress) {
    for (const [key, value] of Object.entries(rawProgress)) {
      const record = sanitizeProgress(value);
      if (record) progress[key] = record;
    }
  }
  const settings = asRecord(obj.settings);
  const threshold = settings?.masteryThreshold === 3 ? 3 : 2;
  const requested = asString(settings?.activeBankId);
  const activeBankId = banks.some((bank) => bank.id === requested) ? requested : banks[0]!.id;
  return {
    version: STATE_VERSION,
    revision: typeof obj.revision === "number" && Number.isFinite(obj.revision) ? obj.revision : 0,
    banks,
    progress,
    settings: { masteryThreshold: threshold, activeBankId },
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

export function restoreMissingSamples(state: AppState, now: number): AppState {
  const present = new Set(state.banks.map((bank) => bank.id));
  const missing = freshSampleBanks(now).filter((bank) => !present.has(bank.id));
  if (missing.length === 0) return state;
  const banks = [...state.banks, ...missing];
  const activeBankId = state.settings.activeBankId || missing[0]!.id;
  return { ...state, banks, settings: { ...state.settings, activeBankId } };
}

export function resetSampleBank(state: AppState, bankId: string, now: number): AppState {
  const template = SAMPLE_TEMPLATES.find((item) => item.id === bankId);
  if (!template) return state;
  const banks = state.banks.map((bank) =>
    bank.id === bankId
      ? {
          ...bank,
          name: template.name,
          description: template.description,
          sample: true,
          questions: template.questions.map(cloneQuestion),
          updatedAt: now,
        }
      : bank,
  );
  const keep = new Set(template.questions.map((question) => progressKey(bankId, question.id)));
  const progress: Record<string, QuestionProgress> = {};
  for (const [key, record] of Object.entries(state.progress)) {
    if (!key.startsWith(`${bankId}:`) || keep.has(key)) progress[key] = record;
  }
  return { ...state, banks, progress };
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
  return {
    version: STATE_VERSION,
    revision: state.revision,
    banks,
    progress: { ...state.progress, ...incoming.progress },
    settings: {
      masteryThreshold: incoming.settings.masteryThreshold,
      activeBankId: state.banks.some((bank) => bank.id === state.settings.activeBankId)
        ? state.settings.activeBankId
        : incoming.settings.activeBankId,
    },
    customReasonTags: [...new Set([...state.customReasonTags, ...incoming.customReasonTags])],
  };
}
