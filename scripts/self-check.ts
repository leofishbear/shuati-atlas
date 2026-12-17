import assert from "node:assert/strict";
import { diffChars } from "../src/lib/diff";
import { gradeBlanks, gradeChoice, normalizeAnswer, splitSynonyms } from "../src/lib/grade";
import { CSV_TEMPLATE, JSON_TEMPLATE, TEXT_GUIDE, materialize, parseImport } from "../src/lib/parse";
import { freshSampleBanks } from "../src/lib/sampleBanks";
import { applyGrade } from "../src/lib/srs";
import { buildDrill, masteryStatus } from "../src/lib/stats";
import { commitReview, createInitialState, setMasteryThreshold } from "../src/lib/state";
import { chooseSnapshot } from "../src/lib/storage";
import { DAY_MS, progressKey } from "../src/lib/types";

const banks = freshSampleBanks(0);
assert.equal(banks.length, 2);
assert.ok(banks.every((bank) => bank.name.includes("示例题库")));
const total = banks.reduce((sum, bank) => sum + bank.questions.length, 0);
assert.ok(total >= 20 && total <= 32, `expected about 30 questions, got ${total}`);
for (const bank of banks) {
  for (const question of bank.questions) {
    assert.ok(question.stem.length > 0, question.id);
    if (question.type === "blank") {
      assert.ok((question.accepts?.length ?? 0) > 0, question.id);
      const graded = gradeBlanks(
        question.accepts!.map((list) => list[0] ?? ""),
        question.accepts!,
      );
      assert.equal(graded.correct, true, question.id);
    } else {
      assert.ok(question.options.length >= 2, question.id);
      assert.equal(gradeChoice(question.answer, question.answer), true);
    }
  }
}

assert.equal(normalizeAnswer("  Ａ　"), "a");
assert.equal(normalizeAnswer("西。"), "西");
assert.equal(normalizeAnswer("１８０"), "180");
assert.equal(normalizeAnswer(" + "), "+");
assert.equal(normalizeAnswer("1.5"), "1.5");
assert.deepEqual(splitSynonyms("增加/上升"), ["增加", "上升"]);
assert.deepEqual(splitSynonyms("1/2"), ["1/2"]);
assert.deepEqual(splitSynonyms("零|0"), ["零", "0"]);

const youden = banks[0]!.questions.find((question) => question.id === "ph-youden")!;
assert.equal(gradeBlanks(["加", "减"], youden.accepts!).correct, true);
assert.equal(gradeBlanks(["＋", "－"], youden.accepts!).correct, true);
assert.equal(gradeBlanks(["加", "乘"], youden.accepts!).correct, false);

const diff = diffChars("职业活", "职业活动");
assert.ok(diff.stdSegs.some((seg) => seg.type === "missing" && seg.text.includes("动")));
assert.ok(diff.userSegs.some((seg) => seg.type === "same"));

const now = Date.parse("2026-06-01T00:00:00Z");
let progress = applyGrade(undefined, {
  correct: false,
  selected: ["B"],
  blanks: [],
  correctLetters: ["A"],
  now,
  threshold: 2,
});
assert.equal(progress.streak, 0);
assert.equal(progress.nextReviewAt, now + DAY_MS);
assert.equal(progress.wrongOptions.B, 1);
assert.equal(masteryStatus(progress, now + 1), "wrong");
assert.equal(masteryStatus(progress, now + DAY_MS), "due");
progress = applyGrade(progress, {
  correct: true,
  selected: ["A"],
  blanks: [],
  correctLetters: ["A"],
  now: now + DAY_MS,
  threshold: 2,
});
assert.equal(progress.streak, 1);
assert.equal(progress.mastered, false);
assert.equal(progress.nextReviewAt, now + DAY_MS + 3 * DAY_MS);
progress = applyGrade(progress, {
  correct: true,
  selected: ["A"],
  blanks: [],
  correctLetters: ["A"],
  now: now + 5 * DAY_MS,
  threshold: 2,
});
assert.equal(progress.mastered, true);
assert.equal(progress.nextReviewAt, undefined);
assert.equal(masteryStatus(progress, now + 5 * DAY_MS), "mastered");

const text = parseImport(TEXT_GUIDE, "text");
assert.equal(text.kind, "questions");
if (text.kind === "questions") {
  assert.equal(text.result.drafts.length, 3);
  assert.equal(text.result.drafts[0]?.type, "single");
  assert.equal(text.result.drafts[1]?.type, "multiple");
  const second = materialize(text.result.drafts[1]!, "t2");
  assert.equal(second.question?.type, "multiple");
  assert.deepEqual(second.question?.answer, ["A", "B", "C"]);
  const third = materialize(text.result.drafts[2]!, "t3");
  assert.equal(third.question?.type, "blank");
  assert.equal(gradeBlanks(["零", "1"], third.question?.accepts ?? []).correct, true);
}

const csv = parseImport(CSV_TEMPLATE, "csv");
assert.equal(csv.kind, "questions");
if (csv.kind === "questions") {
  assert.equal(csv.result.drafts.length, 3);
  assert.equal(csv.result.drafts[0]?.type, "single");
  assert.equal(materialize(csv.result.drafts[1]!, "c2").question?.type, "multiple");
  assert.equal(materialize(csv.result.drafts[2]!, "c3").question?.type, "blank");
}

const json = parseImport(JSON_TEMPLATE, "json");
assert.equal(json.kind, "questions");
if (json.kind === "questions") {
  assert.equal(json.result.bankName, "我的题库");
  assert.equal(json.result.drafts.length, 3);
  assert.equal(json.result.fileWarnings.length, 0);
}

const backup = parseImport(
  JSON.stringify({ format: "shuati-atlas-backup", version: 1, banks: [], progress: {}, settings: {}, customReasonTags: [] }),
  "auto",
);
assert.equal(backup.kind, "backup");

let state = createInitialState(now);
const bank = state.banks[0]!;
const question = bank.questions[0]!;
state = commitReview(state, {
  bankId: bank.id,
  questionId: question.id,
  correct: false,
  selected: ["C"],
  blanks: [],
  correctLetters: question.answer,
  reasons: ["概念混淆"],
  note: "分子是新病例",
  now,
});
const record = state.progress[progressKey(bank.id, question.id)]!;
assert.equal(record.errorReasons[0], "概念混淆");
assert.equal(record.note, "分子是新病例");
const drill = buildDrill(bank, state.progress, now + DAY_MS);
assert.ok(drill.ids.includes(question.id));
state = setMasteryThreshold(state, 3, now);
assert.equal(state.settings.masteryThreshold, 3);

const malformed = parseImport("4. 这道题没有答案\nA. 甲\nB. 乙\n", "text");
assert.equal(malformed.kind, "questions");
if (malformed.kind === "questions") {
  assert.equal(malformed.result.drafts.length, 1);
  assert.equal(malformed.result.drafts[0]?.include, false);
  assert.ok((malformed.result.drafts[0]?.warnings.length ?? 0) > 0);
}

const older = { ...state, revision: 1 };
const newer = { ...state, revision: 2, customReasonTags: ["审题粗心"] };
assert.equal(chooseSnapshot(older, newer)?.revision, 2);
assert.equal(chooseSnapshot(newer, older)?.customReasonTags[0], "审题粗心");
assert.equal(chooseSnapshot(null, older)?.revision, 1);

console.log(`self-check ok · ${total} sample questions`);
