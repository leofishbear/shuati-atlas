import type { Bank, BankStats, MasteryStatus, Question, QuestionProgress } from "./types";
import { progressKey } from "./types";

export function masteryStatus(progress: QuestionProgress | undefined, now: number): MasteryStatus {
  if (!progress || progress.attempts === 0) return "new";
  if (progress.mastered) return "mastered";
  const due = progress.errorCount > 0 && progress.nextReviewAt !== undefined && progress.nextReviewAt <= now;
  if (due) return "due";
  if (progress.errorCount > 0) return "wrong";
  return "practicing";
}

export function isActiveMistake(progress: QuestionProgress | undefined): boolean {
  return Boolean(progress && progress.errorCount > 0 && !progress.mastered);
}

export function bankStats(bank: Bank, progress: Record<string, QuestionProgress>, now: number): BankStats {
  let practiced = 0;
  let attempts = 0;
  let correct = 0;
  let activeMistakes = 0;
  let due = 0;
  let mastered = 0;
  for (const question of bank.questions) {
    const record = progress[progressKey(bank.id, question.id)];
    if (!record || record.attempts === 0) continue;
    practiced += 1;
    attempts += record.attempts;
    correct += record.correctCount;
    if (record.mastered) mastered += 1;
    else if (record.errorCount > 0) {
      activeMistakes += 1;
      if (record.nextReviewAt !== undefined && record.nextReviewAt <= now) due += 1;
    }
  }
  return {
    total: bank.questions.length,
    practiced,
    attempts,
    correct,
    accuracy: attempts > 0 ? correct / attempts : null,
    activeMistakes,
    due,
    mastered,
  };
}

export interface NamedRate {
  name: string;
  attempts: number;
  wrong: number;
  rate: number;
}

function accumulate(
  map: Map<string, { attempts: number; wrong: number }>,
  name: string,
  record: QuestionProgress | undefined,
) {
  const key = name.trim();
  if (!key || !record || record.attempts === 0) return;
  const bucket = map.get(key) ?? { attempts: 0, wrong: 0 };
  bucket.attempts += record.attempts;
  bucket.wrong += record.errorCount;
  map.set(key, bucket);
}

export function weakGroups(
  bank: Bank,
  progress: Record<string, QuestionProgress>,
  kind: "chapter" | "tag",
): NamedRate[] {
  const map = new Map<string, { attempts: number; wrong: number }>();
  for (const question of bank.questions) {
    const record = progress[progressKey(bank.id, question.id)];
    if (kind === "chapter") accumulate(map, question.chapter || "未分章", record);
    else for (const tag of question.tags) accumulate(map, tag, record);
  }
  return [...map.entries()]
    .map(([name, bucket]) => ({
      name,
      attempts: bucket.attempts,
      wrong: bucket.wrong,
      rate: bucket.attempts > 0 ? bucket.wrong / bucket.attempts : 0,
    }))
    .filter((row) => row.attempts > 0)
    .sort((a, b) => b.rate - a.rate || b.wrong - a.wrong || a.name.localeCompare(b.name, "zh"));
}

export interface ReasonSlice {
  name: string;
  questions: number;
  errors: number;
}

export function reasonBreakdown(bank: Bank, progress: Record<string, QuestionProgress>): ReasonSlice[] {
  const map = new Map<string, { questions: number; errors: number }>();
  for (const question of bank.questions) {
    const record = progress[progressKey(bank.id, question.id)];
    if (!record) continue;
    for (const reason of record.errorReasons) {
      const bucket = map.get(reason) ?? { questions: 0, errors: 0 };
      bucket.questions += 1;
      bucket.errors += record.errorCount;
      map.set(reason, bucket);
    }
  }
  return [...map.entries()]
    .map(([name, bucket]) => ({ name, ...bucket }))
    .sort((a, b) => b.questions - a.questions || b.errors - a.errors);
}

export interface BlankSlip {
  text: string;
  count: number;
}

export function blankSlips(bank: Bank, progress: Record<string, QuestionProgress>): BlankSlip[] {
  const map = new Map<string, number>();
  for (const question of bank.questions) {
    if (question.type !== "blank") continue;
    const record = progress[progressKey(bank.id, question.id)];
    if (!record) continue;
    for (const text of record.wrongBlanks) {
      const key = text.trim();
      if (!key) continue;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
  }
  return [...map.entries()]
    .map(([text, count]) => ({ text, count }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, "zh"))
    .slice(0, 8);
}

export interface TrendDay {
  label: string;
  start: number;
  attempts: number;
  correct: number;
}

export function accuracyTrend(
  bank: Bank,
  progress: Record<string, QuestionProgress>,
  now: number,
  days = 14,
): TrendDay[] {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const today = startOfToday.getTime();
  const buckets: TrendDay[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const start = today - offset * 24 * 60 * 60 * 1000;
    const date = new Date(start);
    buckets.push({
      label: `${date.getMonth() + 1}/${date.getDate()}`,
      start,
      attempts: 0,
      correct: 0,
    });
  }
  const ids = new Set(bank.questions.map((question) => question.id));
  for (const [key, record] of Object.entries(progress)) {
    const split = key.indexOf(":");
    if (split < 0) continue;
    if (key.slice(0, split) !== bank.id) continue;
    if (!ids.has(key.slice(split + 1))) continue;
    for (const attempt of record.history) {
      const index = Math.floor((attempt.at - (today - (days - 1) * 24 * 60 * 60 * 1000)) / (24 * 60 * 60 * 1000));
      const bucket = buckets[index];
      if (!bucket) continue;
      bucket.attempts += 1;
      if (attempt.correct) bucket.correct += 1;
    }
  }
  return buckets;
}

export interface DrillPick {
  ids: string[];
  note: string;
}

export function buildDrill(
  bank: Bank,
  progress: Record<string, QuestionProgress>,
  now: number,
  limit = 12,
): DrillPick {
  const groups = weakGroups(bank, progress, "tag").concat(weakGroups(bank, progress, "chapter"));
  const weakNames = new Set(groups.filter((row) => row.attempts >= 2 && row.rate >= 0.34).map((row) => row.name));
  const ranked = bank.questions
    .map((question) => ({ question, score: drillScore(question, progress[progressKey(bank.id, question.id)], now, weakNames) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.question.id.localeCompare(b.question.id));
  const ids = ranked.slice(0, limit).map((item) => item.question.id);
  const due = ids.filter((id) => {
    const record = progress[progressKey(bank.id, id)];
    return record && !record.mastered && record.nextReviewAt !== undefined && record.nextReviewAt <= now;
  }).length;
  const mistakes = ids.filter((id) => isActiveMistake(progress[progressKey(bank.id, id)])).length;
  const note =
    ids.length === 0
      ? "还没有够分量的错题。先顺序或随机做几道，错题和到期题会在这里加权排出来。"
      : `这一卷 ${ids.length} 题：活跃错题 ${mistakes}，其中到期 ${due}。薄弱考点会把相关题往前排。`;
  return { ids, note };
}

function drillScore(question: Question, record: QuestionProgress | undefined, now: number, weakNames: Set<string>): number {
  let score = 0;
  if (record && record.errorCount > 0 && !record.mastered) {
    score += 4 + Math.min(record.errorCount, 5);
    if (record.nextReviewAt !== undefined && record.nextReviewAt <= now) score += 5;
  }
  const names = [question.chapter, ...question.tags];
  if (names.some((name) => weakNames.has(name))) score += 3;
  return score;
}

export function topWrongOptions(record: QuestionProgress | undefined): Array<{ letter: string; count: number }> {
  if (!record) return [];
  return Object.entries(record.wrongOptions)
    .map(([letter, count]) => ({ letter, count }))
    .sort((a, b) => b.count - a.count || a.letter.localeCompare(b.letter));
}
