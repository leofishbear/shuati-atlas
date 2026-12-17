import { DAY_MS, emptyProgress, type QuestionProgress } from "./types";

export function reviewDaysAfterCorrect(streak: number): number {
  if (streak <= 1) return 3;
  if (streak === 2) return 7;
  return 15;
}

export interface GradeInput {
  correct: boolean;
  selected: string[];
  blanks: string[];
  correctLetters: string[];
  now: number;
  threshold: number;
  override?: "as-correct" | "as-wrong";
}

export function applyGrade(prev: QuestionProgress | undefined, input: GradeInput): QuestionProgress {
  const base = prev ?? emptyProgress();
  const history = [
    ...base.history,
    {
      at: input.now,
      correct: input.correct,
      selected: input.selected,
      blanks: input.blanks,
      override: input.override,
    },
  ].slice(-40);

  if (!input.correct) {
    const wrongOptions = { ...base.wrongOptions };
    for (const letter of input.selected) {
      const upper = letter.toUpperCase();
      if (!input.correctLetters.includes(upper)) {
        wrongOptions[upper] = (wrongOptions[upper] ?? 0) + 1;
      }
    }
    const wrongBlanks = [...base.wrongBlanks];
    input.blanks.forEach((text, index) => {
      const trimmed = text.trim();
      if (trimmed) wrongBlanks.push(`第${index + 1}空：${trimmed}`);
    });
    return {
      ...base,
      attempts: base.attempts + 1,
      errorCount: base.errorCount + 1,
      streak: 0,
      mastered: false,
      masteredAt: undefined,
      lastAttemptAt: input.now,
      lastErrorAt: input.now,
      nextReviewAt: input.now + DAY_MS,
      wrongOptions,
      wrongBlanks: wrongBlanks.slice(-24),
      history,
    };
  }

  const streak = base.streak + 1;
  const mastered = streak >= input.threshold;
  const hadMistake = base.errorCount > 0;
  return {
    ...base,
    attempts: base.attempts + 1,
    correctCount: base.correctCount + 1,
    streak,
    mastered,
    masteredAt: mastered ? (base.masteredAt ?? input.now) : undefined,
    lastAttemptAt: input.now,
    nextReviewAt:
      mastered || !hadMistake ? undefined : input.now + reviewDaysAfterCorrect(streak) * DAY_MS,
    history,
  };
}
