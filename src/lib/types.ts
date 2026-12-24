export const APP_VERSION = "v1.0";
export const STATE_VERSION = 1 as const;
export const STORAGE_KEY = "shuati-atlas:v1";
export const THEME_KEY = "shuati-theme";

export type QuestionType = "single" | "multiple" | "blank";
export type MasteryThreshold = 2 | 3;

export interface Question {
  id: string;
  type: QuestionType;
  stem: string;
  /** Choice text without the leading letter. */
  options: string[];
  /** Choice: correct letters. Blank: first acceptable form of each blank. */
  answer: string[];
  /** Blank only. Each inner list is the acceptable synonyms for that blank. */
  accepts?: string[][];
  explanation: string;
  chapter: string;
  tags: string[];
  /** Why a wrong option is wrong, keyed by letter. */
  distractors?: Record<string, string>;
}

export interface AttemptRecord {
  at: number;
  correct: boolean;
  selected: string[];
  blanks: string[];
  override?: "as-correct" | "as-wrong";
}

export interface QuestionProgress {
  attempts: number;
  correctCount: number;
  errorCount: number;
  streak: number;
  lastAttemptAt?: number;
  lastErrorAt?: number;
  nextReviewAt?: number;
  mastered: boolean;
  masteredAt?: number;
  starred?: boolean;
  wrongOptions: Record<string, number>;
  wrongBlanks: string[];
  errorReasons: string[];
  note: string;
  history: AttemptRecord[];
}

export interface Bank {
  id: string;
  name: string;
  description: string;
  sample: boolean;
  createdAt: number;
  updatedAt: number;
  questions: Question[];
}

export interface KnowledgePoint {
  id: string;
  title: string;
  content: string;
  chapter: string;
  tags: string[];
  tip?: string;
}

export interface KnowledgeDeck {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
  items: KnowledgePoint[];
}

export type KnowledgeGrade = "again" | "hard" | "good";

export interface KnowledgeProgress {
  reviews: number;
  streak: number;
  lapses: number;
  level: number;
  lastReviewAt?: number;
  nextReviewAt?: number;
  starred?: boolean;
  note: string;
}

export interface Settings {
  masteryThreshold: MasteryThreshold;
  activeBankId: string;
  activeKnowledgeDeckId?: string;
}

export interface AppState {
  version: typeof STATE_VERSION;
  /** Bumped on every change so a newer local copy wins over a slower IndexedDB write. */
  revision: number;
  banks: Bank[];
  /** `${bankId}:${questionId}` */
  progress: Record<string, QuestionProgress>;
  knowledgeDecks: KnowledgeDeck[];
  /** `${deckId}:${itemId}` */
  knowledgeProgress: Record<string, KnowledgeProgress>;
  settings: Settings;
  customReasonTags: string[];
}

export type MasteryStatus = "new" | "practicing" | "wrong" | "due" | "mastered";

export interface BankStats {
  total: number;
  practiced: number;
  attempts: number;
  correct: number;
  accuracy: number | null;
  activeMistakes: number;
  due: number;
  mastered: number;
}

export const PRESET_REASONS = ["概念混淆", "审题粗心", "记忆模糊", "关键词漏写", "逻辑失误"] as const;

export const REVIEW_LADDER_DAYS = [1, 3, 7, 15] as const;
export const KNOWLEDGE_LADDER_DAYS = [1, 2, 4, 7, 15, 30] as const;
export const DAY_MS = 24 * 60 * 60 * 1000;

export function progressKey(bankId: string, questionId: string): string {
  return `${bankId}:${questionId}`;
}

export function knowledgeKey(deckId: string, itemId: string): string {
  return `${deckId}:${itemId}`;
}

export function emptyProgress(): QuestionProgress {
  return {
    attempts: 0,
    correctCount: 0,
    errorCount: 0,
    streak: 0,
    mastered: false,
    wrongOptions: {},
    wrongBlanks: [],
    errorReasons: [],
    note: "",
    history: [],
  };
}

export function emptyKnowledgeProgress(): KnowledgeProgress {
  return {
    reviews: 0,
    streak: 0,
    lapses: 0,
    level: 0,
    note: "",
  };
}

export function uid(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}
