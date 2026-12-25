import assert from "node:assert/strict";
import { diffChars } from "../src/lib/diff";
import { gradeBlanks, normalizeAnswer, splitSynonyms } from "../src/lib/grade";
import { layoutTextItems, prepareExamText } from "../src/lib/pdf";
import { CSV_TEMPLATE, JSON_TEMPLATE, TEXT_GUIDE, materialize, parseImport, revalidateDraft } from "../src/lib/parse";
import { applyGrade } from "../src/lib/srs";
import { buildDrill, masteryStatus } from "../src/lib/stats";
import { commitReview, createBank, createInitialState, sanitizeState, setMasteryThreshold, upsertQuestion } from "../src/lib/state";
import { chooseSnapshot } from "../src/lib/storage";
import { HISTOLOGY_DECK_ID } from "../src/lib/sampleKnowledge";
import { DAY_MS, progressKey, type Question } from "../src/lib/types";

const initial = createInitialState(0);
assert.equal(initial.banks.length, 0);
assert.equal(initial.knowledgeDecks.length, 1);
assert.equal(initial.knowledgeDecks[0]?.id, HISTOLOGY_DECK_ID);
assert.equal(initial.knowledgeDecks[0]?.items.length, 59);
assert.equal(new Set(initial.knowledgeDecks[0]?.items.map((item) => item.chapter)).size, 14);
assert.ok(initial.knowledgeDecks[0]?.items.every((item) => item.content.includes("{{")));
const stripped = sanitizeState({
  banks: [
    {
      id: "sample-public-health",
      name: "预防医学与公共卫生基础示例题库",
      sample: true,
      questions: [{ id: "q", type: "single", stem: "示例", options: ["甲", "乙"], answer: ["A"] }],
    },
    {
      id: "mine",
      name: "我的题库",
      sample: false,
      questions: [{ id: "q2", type: "single", stem: "自建", options: ["甲", "乙"], answer: ["A"] }],
    },
  ],
  progress: {
    "sample-public-health:q": { attempts: 1, history: [] },
    "mine:q2": { attempts: 2, history: [] },
  },
  settings: { activeBankId: "sample-public-health", masteryThreshold: 2 },
});
assert.equal(stripped?.banks.length, 1);
assert.equal(stripped?.banks[0]?.id, "mine");
assert.equal(stripped?.settings.activeBankId, "mine");
assert.equal(stripped?.progress["sample-public-health:q"], undefined);
assert.equal(stripped?.progress["mine:q2"]?.attempts, 2);
assert.equal(stripped?.knowledgeDecks[0]?.id, HISTOLOGY_DECK_ID);
assert.equal(stripped?.knowledgeDecks[0]?.items.length, 59);

const emptyOwn = sanitizeState({
  banks: [],
  progress: {},
  settings: { masteryThreshold: 2, activeBankId: "" },
});
assert.equal(emptyOwn?.banks.length, 0);
assert.equal(emptyOwn?.knowledgeDecks[0]?.items.length, 59);

assert.equal(normalizeAnswer("  Ａ　"), "a");
assert.equal(normalizeAnswer("西。"), "西");
assert.equal(normalizeAnswer("１８０"), "180");
assert.equal(normalizeAnswer(" + "), "+");
assert.equal(normalizeAnswer("1.5"), "1.5");
assert.deepEqual(splitSynonyms("增加/上升"), ["增加", "上升"]);
assert.deepEqual(splitSynonyms("1/2"), ["1/2"]);
assert.deepEqual(splitSynonyms("零|0"), ["零", "0"]);

assert.equal(gradeBlanks(["加", "减"], [["加", "＋"], ["减", "－"]]).correct, true);
assert.equal(gradeBlanks(["＋", "－"], [["加", "＋"], ["减", "－"]]).correct, true);
assert.equal(gradeBlanks(["加", "乘"], [["加", "＋"], ["减", "－"]]).correct, false);

const laidOut = layoutTextItems([
  { str: "1.", x: 40, y: 700, width: 16, height: 12, eol: false },
  { str: "发病率的分子是？", x: 60, y: 700, width: 140, height: 12, eol: false },
  { str: "A.", x: 40, y: 676, width: 16, height: 12, eol: false },
  { str: "新发", x: 60, y: 676, width: 28, height: 12, eol: false },
  { str: "B.", x: 180, y: 676, width: 16, height: 12, eol: false },
  { str: "旧病", x: 200, y: 676, width: 28, height: 12, eol: false },
  { str: "答案：A", x: 40, y: 640, width: 64, height: 12, eol: false },
]);
const fromPdf = parseImport(laidOut, "text");
assert.equal(fromPdf.kind, "questions");
if (fromPdf.kind === "questions") {
  assert.equal(fromPdf.result.drafts.length, 1);
  assert.equal(fromPdf.result.drafts[0]?.type, "single");
  assert.equal(fromPdf.result.drafts[0]?.options[0], "新发");
  assert.equal(fromPdf.result.drafts[0]?.answerText, "A");
}
assert.ok(prepareExamText("1. 题干 A. 甲 B. 乙").includes("\nA."));

const keyed = parseImport(
  ["第 1 章", "1、python 是一种_____类型的语言。", "A、机器语言", "B、解释", "C、编译", "D、汇编语言", "2、输出是", "A、4 B、5 C、1 D、错误", "第 1 章", "1-2 BC"].join("\n"),
  "text",
);
assert.equal(keyed.kind, "questions");
if (keyed.kind === "questions") {
  assert.equal(keyed.result.drafts.length, 2);
  assert.equal(keyed.result.drafts[0]?.type, "single");
  assert.equal(keyed.result.drafts[0]?.answerText, "B");
  assert.equal(keyed.result.drafts[0]?.options[1], "解释");
  assert.equal(keyed.result.drafts[0]?.chapter, "第 1 章");
  assert.equal(keyed.result.drafts[0]?.include, true);
  assert.equal(keyed.result.drafts[1]?.options.length, 4);
  assert.equal(keyed.result.drafts[1]?.answerText, "C");
}

const loose = parseImport(
  ["1、读操作方法是", "A、read B、readline C、readall D readtext", "2、命令是", ".A、fd() B、seth() C、right() D、circle()", "1-2 DA"].join("\n"),
  "text",
);
assert.equal(loose.kind, "questions");
if (loose.kind === "questions") {
  assert.equal(loose.result.drafts[0]?.options[3], "readtext");
  assert.equal(loose.result.drafts[0]?.answerText, "D");
  assert.equal(loose.result.drafts[1]?.options[0], "fd()");
  assert.equal(loose.result.drafts[1]?.answerText, "A");
}

const decimalStem = parseImport(
  ["12、输出结果是", "A、1.50", "B、1", "13.1.5 的结果属于哪种类型", "A、整数", "B、浮点", "12-13 AB"].join("\n"),
  "text",
);
assert.equal(decimalStem.kind, "questions");
if (decimalStem.kind === "questions") {
  assert.equal(decimalStem.result.drafts.length, 2);
  assert.equal(decimalStem.result.drafts[1]?.stem.includes("哪种类型"), true);
  assert.equal(decimalStem.result.drafts[1]?.answerText, "B");
  assert.equal(decimalStem.result.drafts[0]?.options[0], "1.50");
}

const gaps = parseImport(
  [
    "1、python 语言通过——体现语句之间的逻辑关系。",
    "A、{ }",
    "B、( )",
    "C、缩进",
    "D、自动识别逻辑",
    "2、以下说法错误的是——。",
    "A、短句",
    "B、这是一整句用来判断对错的说法，不该让人把整句敲进去。",
    "3、以下不是 IPO 模式的是——。",
    "A、input",
    "B、program",
    "C、process",
    "D、output",
    "1-3 CBB",
  ].join("\n"),
  "text",
);
assert.equal(gaps.kind, "questions");
if (gaps.kind === "questions") {
  assert.equal(gaps.result.drafts[0]?.type, "single");
  assert.equal(gaps.result.drafts[0]?.answerText, "C");
  assert.equal(gaps.result.drafts[0]?.options[2], "缩进");
  assert.equal(gaps.result.drafts[1]?.type, "single");
  assert.equal(gaps.result.drafts[1]?.answerText, "B");
  assert.equal(gaps.result.drafts[2]?.type, "single");
  assert.equal(gaps.result.drafts[2]?.answerText, "B");
}

const wordA = parseImport(
  ["10、a 和 b 是两个列表,将它们合并。", "A、a+b", "B、a.update(b)", "C、[a, b]", "D、ab", "10-10 A"].join("\n"),
  "text",
);
assert.equal(wordA.kind, "questions");
if (wordA.kind === "questions") {
  assert.equal(wordA.result.drafts[0]?.type, "single");
  assert.equal(wordA.result.drafts[0]?.stem.includes("两个列表"), true);
  assert.equal(wordA.result.drafts[0]?.options[0], "a+b");
}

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
state = createBank(state, "自测", now, "bank-test");
const question: Question = {
  id: "q1",
  type: "single",
  stem: "发病率的分子是？",
  options: ["新发", "旧病", "死亡", "人口"],
  answer: ["A"],
  explanation: "",
  chapter: "流行病学",
  tags: ["发病率"],
};
state = upsertQuestion(state, "bank-test", question, now);
const bank = state.banks[0]!;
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
  const kept = revalidateDraft({ ...malformed.result.drafts[0]!, include: true });
  assert.equal(kept.include, true);
  assert.ok(kept.warnings.length > 0);
}

const older = { ...state, revision: 1 };
const newer = { ...state, revision: 2, customReasonTags: ["审题粗心"] };
assert.equal(chooseSnapshot(older, newer)?.revision, 2);
assert.equal(chooseSnapshot(newer, older)?.customReasonTags[0], "审题粗心");
assert.equal(chooseSnapshot(null, older)?.revision, 1);

console.log("self-check ok");
