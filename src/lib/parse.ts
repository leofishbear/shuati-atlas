import { parseChoiceLetters, splitBlankParts, splitSynonyms } from "./grade";
import type { Question, QuestionType } from "./types";
import { uid } from "./types";

const BLANK_SRC = "_{2,}|＿{2,}|（\\s*）|【\\s*】|—{2,}|―{2,}|–{2,}|－{2,}";

export function countBlanks(stem: string): number {
  return stem.match(new RegExp(BLANK_SRC, "g"))?.length ?? 0;
}

export type StemPart = { kind: "text"; text: string } | { kind: "blank"; index: number };

export function splitStem(stem: string): StemPart[] {
  const re = new RegExp(BLANK_SRC, "g");
  const parts: StemPart[] = [];
  let last = 0;
  let index = 0;
  for (const match of stem.matchAll(re)) {
    const at = match.index ?? 0;
    if (at > last) parts.push({ kind: "text", text: stem.slice(last, at) });
    parts.push({ kind: "blank", index });
    index += 1;
    last = at + match[0].length;
  }
  if (last < stem.length) parts.push({ kind: "text", text: stem.slice(last) });
  if (parts.length === 0) parts.push({ kind: "text", text: stem });
  return parts;
}

export interface ImportDraft {
  key: string;
  include: boolean;
  type: QuestionType;
  stem: string;
  options: string[];
  answerText: string;
  explanation: string;
  chapter: string;
  tagsText: string;
  warnings: string[];
}

export interface ParseResult {
  format: "json" | "csv" | "text";
  bankName: string;
  drafts: ImportDraft[];
  fileWarnings: string[];
}

export type ImportParse =
  | { kind: "backup"; payload: unknown }
  | { kind: "questions"; result: ParseResult };

const TYPE_ALIASES: Record<string, QuestionType> = {
  single: "single",
  sc: "single",
  单选: "single",
  单选题: "single",
  单项选择: "single",
  单项选择题: "single",
  multiple: "multiple",
  mc: "multiple",
  多选: "multiple",
  多选题: "multiple",
  多项选择: "multiple",
  多项选择题: "multiple",
  不定项: "multiple",
  blank: "blank",
  fill: "blank",
  填空: "blank",
  填空题: "blank",
};

export function canonicalType(raw: string | undefined): QuestionType | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase().replace(/\s+/g, "");
  return TYPE_ALIASES[key] ?? null;
}

export function splitTags(raw: string | string[] | undefined): string[] {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : raw.split(/[,，、;；|｜/／]/);
  const out: string[] = [];
  for (const item of list) {
    const tag = item.trim();
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out;
}

export function stripOptionPrefix(text: string): string {
  return text
    .trim()
    .normalize("NFKC")
    .replace(/^(?:[A-H]\s*[.、)）]\s*|[（(]\s*[A-H]\s*[）)]\s*)/i, "")
    .trim();
}

function explodeOptionString(raw: string): string[] {
  const text = raw.trim();
  if (!text) return [];
  if (text.includes("\n")) return text.split(/\n+/);
  if (text.includes("|") || text.includes("｜")) return text.split(/[|｜]/);
  const normalized = text.normalize("NFKC");
  if (/[A-H]\s*[.、)）]/.test(normalized) && /[;；]/.test(text)) return text.split(/[;；]/);
  return [text];
}

export function splitOptions(raw: string | string[] | undefined): string[] {
  if (!raw) return [];
  const bits = Array.isArray(raw) ? raw.flatMap((item) => explodeOptionString(String(item))) : explodeOptionString(raw);
  return bits.map((item) => stripOptionPrefix(item)).filter(Boolean);
}

export function materialize(draft: Pick<ImportDraft, "type" | "stem" | "options" | "answerText" | "explanation" | "chapter" | "tagsText">, id: string): {
  question: Question | null;
  warnings: string[];
} {
  const warnings: string[] = [];
  const stem = draft.stem.trim();
  if (!stem) return { question: null, warnings: ["题干是空的"] };
  const tags = splitTags(draft.tagsText);
  const chapter = draft.chapter.trim();
  const explanation = draft.explanation.trim();
  const options = draft.options.map((option) => stripOptionPrefix(option)).filter(Boolean);

  if (draft.type === "blank") {
    if (!draft.answerText.trim()) return { question: null, warnings: ["填空题还没有答案"] };
    const blankCount = countBlanks(stem);
    const parts = splitBlankParts(draft.answerText, Math.max(blankCount, 1));
    if (blankCount > 1 && parts.length !== blankCount) {
      warnings.push(`题干有 ${blankCount} 处空，答案分成了 ${parts.length} 段。多空请用中文分号「；」隔开`);
    }
    if (blankCount === 0) warnings.push("题干里没有 ____、—— 或（ ），入库后会按答案段数显示空");
    const slots = Math.max(blankCount, parts.length, 1);
    const accepts = Array.from({ length: slots }, (_, index) => splitSynonyms(parts[index] ?? ""));
    if (accepts.some((list) => list.length === 0)) warnings.push("有的空没有写上答案");
    if (accepts.every((list) => list.length === 0)) return { question: null, warnings };
    return {
      question: {
        id,
        type: "blank",
        stem,
        options: [],
        answer: accepts.map((list) => list[0] ?? ""),
        accepts,
        explanation,
        chapter,
        tags,
      },
      warnings,
    };
  }

  if (options.length < 2) return { question: null, warnings: ["选择题至少需要两个选项"] };
  const letters = parseChoiceLetters(draft.answerText, options.length);
  if (!letters || letters.length === 0) {
    return { question: null, warnings: ["答案需要写成选项字母，例如 B，或多选 A,C"] };
  }
  const outOfRange = letters.filter((letter) => letter.charCodeAt(0) - 65 >= options.length);
  if (outOfRange.length > 0) return { question: null, warnings: [`答案 ${outOfRange.join("、")} 超出了选项范围`] };

  let type: QuestionType = draft.type === "multiple" ? "multiple" : "single";
  if (type === "single" && letters.length > 1) {
    type = "multiple";
    warnings.push("答案里有多个字母，已按多选题处理");
  }
  if (type === "multiple" && letters.length < 2) warnings.push("这道多选题目前只标了一个正确选项");
  return {
    question: {
      id,
      type,
      stem,
      options,
      answer: [...letters].sort(),
      explanation,
      chapter,
      tags,
    },
    warnings,
  };
}

function withWarnings(draft: ImportDraft): ImportDraft {
  const { warnings } = materialize(draft, "preview");
  const include = draft.include && warnings.every((warning) => !warning.includes("是空的") && !warning.includes("还没有") && !warning.includes("至少需要") && !warning.includes("需要写成") && !warning.includes("超出了"));
  return { ...draft, warnings, include: draft.stem.trim() ? include : false };
}

function draftBase(partial: Omit<ImportDraft, "warnings" | "include" | "key"> & { key?: string; include?: boolean }): ImportDraft {
  return withWarnings({
    key: partial.key ?? uid("row"),
    include: partial.include ?? true,
    type: partial.type,
    stem: partial.stem,
    options: partial.options,
    answerText: partial.answerText,
    explanation: partial.explanation,
    chapter: partial.chapter,
    tagsText: partial.tagsText,
    warnings: [],
  });
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function pickString(obj: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string") return value;
    if (typeof value === "number") return String(value);
  }
  return "";
}

function isBackupShape(value: unknown): boolean {
  const obj = asRecord(value);
  if (!obj) return false;
  return obj.format === "shuati-atlas-backup" && Array.isArray(obj.banks);
}

export function detectFormat(text: string): "json" | "csv" | "text" {
  const trimmed = text.trim().replace(/^\uFEFF/, "");
  if (!trimmed) return "text";
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return "json";
  const first = trimmed.split(/\n/, 1)[0] ?? "";
  const commas = (first.match(/,/g) ?? []).length;
  const tabs = (first.match(/\t/g) ?? []).length;
  const semis = (first.match(/;/g) ?? []).length;
  if (tabs >= 2 || commas >= 2 || semis >= 2) return "csv";
  if (/题干|题型|答案|stem|options/i.test(first) && commas + tabs + semis >= 1) return "csv";
  return "text";
}

function answerToText(answer: unknown): string {
  if (Array.isArray(answer)) return answer.map((item) => String(item).trim()).filter(Boolean).join("；");
  if (typeof answer === "string") return answer;
  if (typeof answer === "number") return String(answer);
  return "";
}

function looseToDraft(value: unknown, index: number): ImportDraft {
  const obj = asRecord(value);
  if (!obj) {
    return draftBase({
      type: "single",
      stem: "",
      options: [],
      answerText: "",
      explanation: "",
      chapter: "",
      tagsText: "",
      include: false,
      key: `json-${index + 1}`,
    });
  }
  const hinted = canonicalType(pickString(obj, ["type", "题型", "questionType"]));
  const stem = pickString(obj, ["stem", "题干", "question", "题目", "title"]);
  const options = splitOptions(
    Array.isArray(obj.options)
      ? (obj.options as unknown[]).map((item) => String(item))
      : Array.isArray(obj.选项)
        ? (obj.选项 as unknown[]).map((item) => String(item))
        : pickString(obj, ["options", "选项"]),
  );
  const answerText = answerToText(obj.answer ?? obj.答案 ?? obj.answers);
  const letters = options.length >= 2 ? parseChoiceLetters(answerText, options.length) : null;
  const type: QuestionType =
    hinted ??
    (letters && letters.length > 1 ? "multiple" : letters && letters.length === 1 ? "single" : options.length >= 2 ? "single" : "blank");
  const tags = obj.tags ?? obj.考点 ?? obj.标签 ?? obj.知识点;
  return draftBase({
    key: `json-${index + 1}`,
    type,
    stem,
    options,
    answerText,
    explanation: pickString(obj, ["explanation", "解析", "analysis"]),
    chapter: pickString(obj, ["chapter", "章节", "章"]),
    tagsText: Array.isArray(tags) ? (tags as unknown[]).map((item) => String(item)).join("、") : pickString(obj, ["tags", "考点", "标签", "知识点"]),
  });
}

function parseJson(text: string): ImportParse {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return {
      kind: "questions",
      result: { format: "json", bankName: "", drafts: [], fileWarnings: ["JSON 无法解析。请检查引号、逗号和括号是否成对。"] },
    };
  }
  if (isBackupShape(data)) return { kind: "backup", payload: data };
  let bankName = "";
  let list: unknown[] = [];
  if (Array.isArray(data)) list = data;
  else {
    const obj = asRecord(data);
    if (!obj) {
      return { kind: "questions", result: { format: "json", bankName: "", drafts: [], fileWarnings: ["JSON 顶层需要是题目数组，或带 questions 的对象。"] } };
    }
    bankName = pickString(obj, ["name", "题库", "title"]);
    const questions = obj.questions ?? obj.items ?? obj.题库内容;
    if (!Array.isArray(questions)) {
      return { kind: "questions", result: { format: "json", bankName, drafts: [], fileWarnings: ["没有找到 questions 数组。"] } };
    }
    list = questions;
  }
  return {
    kind: "questions",
    result: { format: "json", bankName, drafts: list.map((item, index) => looseToDraft(item, index)), fileWarnings: [] },
  };
}

function detectDelimiter(headerLine: string): "," | "\t" | ";" {
  const count = (delimiter: string) => {
    let n = 0;
    let quotes = false;
    for (let i = 0; i < headerLine.length; i += 1) {
      const ch = headerLine[i];
      if (ch === '"') quotes = !quotes;
      else if (!quotes && ch === delimiter) n += 1;
    }
    return n;
  };
  const tabs = count("\t");
  const semis = count(";");
  const commas = count(",");
  if (tabs >= commas && tabs >= semis && tabs > 0) return "\t";
  if (semis > commas && semis > 0) return ";";
  return ",";
}

export function parseDelimited(text: string, delimiter: "," | "\t" | ";"): string[][] {
  const source = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quotes = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i] ?? "";
    if (quotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quotes = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') {
      quotes = true;
      continue;
    }
    if (ch === delimiter) {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += ch;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((item) => item.some((value) => value.trim()));
}

const HEADER_FIELDS: Record<string, "type" | "stem" | "options" | "answer" | "explanation" | "chapter" | "tags"> = {
  type: "type",
  题型: "type",
  questiontype: "type",
  stem: "stem",
  题干: "stem",
  question: "stem",
  题目: "stem",
  options: "options",
  选项: "options",
  answer: "answer",
  答案: "answer",
  answers: "answer",
  explanation: "explanation",
  解析: "explanation",
  analysis: "explanation",
  chapter: "chapter",
  章节: "chapter",
  tags: "tags",
  考点: "tags",
  标签: "tags",
  知识点: "tags",
};

function headerKey(cell: string): (typeof HEADER_FIELDS)[string] | null {
  const key = cell.trim().toLowerCase().replace(/\s+/g, "").replace(/^\uFEFF/, "");
  return HEADER_FIELDS[key] ?? null;
}

function parseCsv(text: string): ParseResult {
  const firstLine = text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] ?? "";
  const delimiter = detectDelimiter(firstLine);
  const rows = parseDelimited(text, delimiter);
  if (rows.length === 0) {
    return { format: "csv", bankName: "", drafts: [], fileWarnings: ["表格是空的。"] };
  }
  const headerCells = rows[0] ?? [];
  const mapped = headerCells.map((cell) => headerKey(cell));
  const headerHits = mapped.filter(Boolean).length;
  const hasHeader = headerHits >= 2;
  const fileWarnings: string[] = [];
  if (!hasHeader) fileWarnings.push("没有认出表头，已按「题型、题干、选项、答案、解析、章节、考点」的顺序读取。");
  const indexOf = (field: NonNullable<(typeof mapped)[number]>, fallback: number) => {
    if (!hasHeader) return fallback;
    const found = mapped.indexOf(field);
    return found >= 0 ? found : -1;
  };
  const columns = {
    type: indexOf("type", 0),
    stem: indexOf("stem", 1),
    options: indexOf("options", 2),
    answer: indexOf("answer", 3),
    explanation: indexOf("explanation", 4),
    chapter: indexOf("chapter", 5),
    tags: indexOf("tags", 6),
  };
  const body = hasHeader ? rows.slice(1) : rows;
  const cell = (row: string[], index: number) => (index >= 0 ? (row[index] ?? "").trim() : "");
  const drafts = body.map((row, index) => {
    const hinted = canonicalType(cell(row, columns.type));
    const stem = cell(row, columns.stem);
    const options = splitOptions(cell(row, columns.options));
    const answerText = cell(row, columns.answer);
    const letters = options.length >= 2 ? parseChoiceLetters(answerText, options.length) : null;
    const type: QuestionType =
      hinted ??
      (letters && letters.length > 1 ? "multiple" : letters && letters.length === 1 ? "single" : options.length >= 2 ? "single" : "blank");
    return draftBase({
      key: `csv-${index + 1}`,
      type,
      stem,
      options,
      answerText,
      explanation: cell(row, columns.explanation),
      chapter: cell(row, columns.chapter),
      tagsText: cell(row, columns.tags),
    });
  });
  if (drafts.length === 0) fileWarnings.push("表头之下没有题目。");
  return { format: "csv", bankName: "", drafts, fileWarnings };
}

function cleanLine(raw: string): string {
  return raw.replace(/^\s{0,3}#{1,6}\s*/, "").replace(/\*\*/g, "").replace(/^\s*>\s?/, "");
}

function matchQuestionStart(line: string): { number: number; rest: string; followsDecimal?: boolean } | null {
  const trimmed = line.trim();
  const paren = trimmed.match(/^[（(]\s*(\d{1,4})\s*[）)]\s*(.*)$/);
  if (paren) return { number: Number(paren[1]), rest: paren[2] ?? "" };
  const numbered = trimmed.match(/^(?:第\s*)?(\d{1,4})\s*([.、)）])\s*(.*)$/);
  if (!numbered) return null;
  const rest = numbered[3] ?? "";
  const followsDecimal = numbered[2] === "." && /^\d/.test(rest);
  if (followsDecimal && !(/[\u3400-\u9fff]/.test(rest) && rest.length > 8)) return null;
  return { number: Number(numbered[1]), rest, followsDecimal };
}

function promoteFillIn(draft: ImportDraft): ImportDraft {
  if (draft.type !== "single" || draft.options.length < 2) return draft;
  if (!/_{2,}|＿{2,}|—{2,}|―{2,}|–{2,}|－{2,}/.test(draft.stem)) return draft;
  const letters = parseChoiceLetters(draft.answerText, draft.options.length);
  if (!letters || letters.length !== 1) return draft;
  const option = draft.options[letters[0]!.charCodeAt(0) - 65]?.trim() ?? "";
  if (!option || option.length > 24 || /[。；;]/.test(option)) return draft;
  return draftBase({ ...draft, include: true, type: "blank", options: [], answerText: option });
}

function splitInlineOptions(line: string): string[] {
  const normalized = line
    .normalize("NFKC")
    .replace(/^[.。]\s*(?=[A-H]\s*[.、)）])/i, "")
    .replace(/([)）\]】])\s*(?=[A-H]\s*[.、)）])/g, "$1\n");
  if (normalized.includes("\n")) return normalized.split("\n").flatMap((part) => splitInlineOptions(part.trim())).filter(Boolean);
  const hits = [...normalized.matchAll(/([A-H])\s*[.、)）]\s*/gi)].filter((hit) => {
    const at = hit.index ?? 0;
    return at === 0 || /\s/.test(normalized[at - 1] ?? "");
  });
  if (hits.length < 2) return [line];
  const letters = hits.map((hit) => (hit[1] ?? "").toUpperCase());
  const sequential = letters.every((letter, index) => index === 0 || letter.charCodeAt(0) === (letters[index - 1] ?? "").charCodeAt(0) + 1);
  if (!sequential) return [line];
  const bounds = hits.map((hit) => hit.index ?? 0);
  const lastLetter = letters[letters.length - 1] ?? "A";
  const nextLetter = String.fromCharCode(lastLetter.charCodeAt(0) + 1);
  if (nextLetter <= "H") {
    const lastStart = bounds[bounds.length - 1] ?? 0;
    const bare = new RegExp(`\\s+(${nextLetter})\\s+(\\S.*)$`, "i").exec(normalized.slice(lastStart));
    if (bare && bare.index > 0) bounds.push(lastStart + bare.index + bare[0].indexOf(bare[1] ?? "D"));
  }
  const parts: string[] = [];
  const head = normalized.slice(0, bounds[0] ?? 0).trim();
  if (head) parts.push(head);
  bounds.forEach((start, index) => {
    const end = index + 1 < bounds.length ? bounds[index + 1] ?? normalized.length : normalized.length;
    const chunk = normalized.slice(start, end).trim();
    if (chunk) parts.push(chunk);
  });
  return parts.length >= 2 ? parts : [line];
}

function prettyChapter(name: string): string {
  const chapter = name.match(/^第(.+)章$/);
  if (chapter) return `第 ${chapter[1]} 章`;
  return name;
}

function assignAnswerKey(blob: string, from: number, to: number): Map<number, string> | null {
  if (to < from || to - from > 80) return null;
  const span = to - from + 1;
  const compact = blob.toUpperCase().replace(/[^A-H]/g, "");
  const assigned = new Map<number, string>();
  if (compact.length === span) {
    for (let index = 0; index < span; index += 1) assigned.set(from + index, compact[index] ?? "");
    return assigned;
  }
  const tokens = blob
    .toUpperCase()
    .split(/[\s,，、;；]+/)
    .filter((token) => /^[A-H]+$/.test(token));
  if (tokens.length !== span) return null;
  tokens.forEach((token, index) => assigned.set(from + index, token.split("").join(",")));
  return assigned;
}

function takeAnswerKey(raw: string): { from: number; to: number; letters: Map<number, string> } | null {
  const line = raw.trim().normalize("NFKC");
  const match = line.match(/^(\d{1,3})\s*[-–—~～至到]\s*(\d{1,3})\s+([A-H][A-H\s,，、]*)$/i);
  if (!match) return null;
  const letters = assignAnswerKey(match[3] ?? "", Number(match[1]), Number(match[2]));
  if (!letters) return null;
  return { from: Number(match[1]), to: Number(match[2]), letters };
}

function chapterHeading(line: string): { name: string; rest: string } | null {
  if (/[.…·]{4,}/.test(line)) return null;
  const match = line.trim().match(/^(第\s*[0-9０-９一二三四五六七八九十百]+\s*章|模拟考试)(?:答案)?\s*[:：]?\s*(.*)$/);
  if (!match) return null;
  return { name: (match[1] ?? "").replace(/\s+/g, ""), rest: (match[2] ?? "").trim() };
}

function matchOption(line: string): { letter: string; text: string } | null {
  const match = line.trim().normalize("NFKC").match(/^([A-H])\s*(?:[.、)）]\s*|\s+)(\S.*)$/);
  if (!match) return null;
  return { letter: (match[1] ?? "").toUpperCase(), text: (match[2] ?? "").trim() };
}

const ANSWER_RE = /^(?:【\s*(?:正确答案|参考答案|答案)\s*】\s*[:：]?\s*(.*)|(?:正确答案|参考答案|答案)\s*[:：]\s*(.*))$/;
const EXPLAIN_RE = /^(?:【\s*(?:解析|解答|说明)\s*】\s*[:：]?\s*(.*)|(?:解析|解答|说明)\s*[:：]\s*(.*))$/;
const CHAPTER_RE = /^(?:章节|章)\s*[:：]\s*(.*)$/;
const TAG_RE = /^(?:考点|知识点|标签|知识要点)\s*[:：]\s*(.*)$/;
const BOTH_RE = /^(?:考点\s*[/／]\s*章节|章节\s*[/／]\s*考点)\s*[:：]\s*(.*)$/;
const TYPE_RE = /^题型\s*[:：]\s*(.*)$/;

function capture(match: RegExpMatchArray | null): string | null {
  if (!match) return null;
  return (match[1] ?? match[2] ?? "").trim();
}

function joinStem(lines: string[]): string {
  let out = "";
  for (const line of lines) {
    const part = line.trim();
    if (!part) continue;
    if (!out) {
      out = part;
      continue;
    }
    const prev = out[out.length - 1] ?? "";
    const next = part[0] ?? "";
    const needsSpace = /[A-Za-z0-9]$/.test(prev) && /[A-Za-z0-9]/.test(next);
    out += needsSpace ? ` ${part}` : part;
  }
  return out;
}

function parseBlock(rawLines: string[], index: number): ImportDraft {
  const cleaned = rawLines.map((line) => cleanLine(line));
  const optionAt = new Set<number>();
  let expected = "A";
  cleaned.forEach((line, lineIndex) => {
    const option = matchOption(line);
    if (!option || option.letter !== expected) return;
    optionAt.add(lineIndex);
    expected = String.fromCharCode(expected.charCodeAt(0) + 1);
  });
  const useOptions = optionAt.size >= 2;
  const stemLines: string[] = [];
  const options: string[] = [];
  const explanation: string[] = [];
  let answer = "";
  let chapter = "";
  let tagsText = "";
  let typeHint = "";
  let mode: "stem" | "option" | "answer" | "explanation" = "stem";

  cleaned.forEach((line, lineIndex) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const typeText = capture(trimmed.match(TYPE_RE));
    if (typeText !== null && TYPE_RE.test(trimmed)) {
      typeHint = typeText;
      return;
    }
    const both = capture(trimmed.match(BOTH_RE));
    if (both !== null && BOTH_RE.test(trimmed)) {
      if (!chapter) chapter = both;
      tagsText = tagsText ? `${tagsText}、${both}` : both;
      return;
    }
    const answerText = capture(trimmed.match(ANSWER_RE));
    if (answerText !== null && ANSWER_RE.test(trimmed)) {
      answer = answerText;
      mode = "answer";
      return;
    }
    const explainText = capture(trimmed.match(EXPLAIN_RE));
    if (explainText !== null && EXPLAIN_RE.test(trimmed)) {
      if (explainText) explanation.push(explainText);
      mode = "explanation";
      return;
    }
    const chapterText = capture(trimmed.match(CHAPTER_RE));
    if (chapterText !== null && CHAPTER_RE.test(trimmed)) {
      chapter = chapterText;
      return;
    }
    const tagText = capture(trimmed.match(TAG_RE));
    if (tagText !== null && TAG_RE.test(trimmed)) {
      tagsText = tagsText ? `${tagsText}、${tagText}` : tagText;
      return;
    }
    if (useOptions && optionAt.has(lineIndex)) {
      const option = matchOption(trimmed);
      if (option) options.push(option.text);
      mode = "option";
      return;
    }
    if (mode === "answer") {
      answer = answer ? `${answer}\n${trimmed}` : trimmed;
      return;
    }
    if (mode === "explanation") {
      explanation.push(trimmed);
      return;
    }
    if (mode === "option") {
      const last = options.length - 1;
      if (last >= 0 && (/^\s+\S/.test(rawLines[lineIndex] ?? "") || trimmed.length <= 40)) {
        options[last] = `${options[last] ?? ""}${trimmed}`;
      } else explanation.push(trimmed);
      return;
    }
    stemLines.push(trimmed);
  });

  const stem = joinStem(stemLines);
  const hinted = canonicalType(typeHint);
  const letters = options.length >= 2 ? parseChoiceLetters(answer, options.length) : null;
  const type: QuestionType =
    hinted === "blank"
      ? "blank"
      : hinted === "multiple" || hinted === "single"
        ? hinted
        : letters && letters.length > 1
          ? "multiple"
          : letters && letters.length === 1
            ? "single"
            : options.length >= 2
              ? "single"
              : "blank";
  return draftBase({
    key: `text-${index + 1}`,
    type,
    stem,
    options: type === "blank" ? [] : options,
    answerText: answer,
    explanation: explanation.join("").trim(),
    chapter,
    tagsText,
  });
}

function parseText(text: string): ParseResult {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const blocks: { number: number; chapter: string; lines: string[] }[] = [];
  const preamble: string[] = [];
  const answerKeys = new Map<string, string>();
  let chapter = "";
  let current: { number: number; chapter: string; lines: string[] } | null = null;

  const rememberKey = (raw: string, scope: string) => {
    const key = takeAnswerKey(raw);
    if (!key) return false;
    for (const [number, letters] of key.letters) answerKeys.set(`${scope}#${number}`, letters);
    return true;
  };

  for (const raw of lines) {
    const cleaned = cleanLine(raw).trim();
    if (!cleaned || /^[一二三四五六七八九十]+、\s*\S{1,16}$/.test(cleaned)) continue;
    const heading = chapterHeading(cleaned);
    if (heading) {
      chapter = heading.name;
      if (heading.rest) rememberKey(heading.rest, chapter);
      continue;
    }
    if (rememberKey(cleaned, chapter)) continue;
    for (const piece of splitInlineOptions(cleaned)) {
      const start = matchQuestionStart(piece);
      const continues = start?.followsDecimal && start.number !== (current?.number ?? 0) + 1;
      if (start && !continues) {
        if (current) blocks.push(current);
        current = { number: start.number, chapter, lines: [start.rest] };
        continue;
      }
      if (current) current.lines.push(piece);
      else preamble.push(piece);
    }
  }
  if (current) blocks.push(current);
  const fileWarnings: string[] = [];
  if (blocks.length === 0) {
    if (!text.trim()) return { format: "text", bankName: "", drafts: [], fileWarnings: ["没有读到题目。"] };
    fileWarnings.push("没有识别到 1. 、1、或（1）这样的题号，已把全文当作一道题。");
    return { format: "text", bankName: "", drafts: [parseBlock(lines, 0)], fileWarnings };
  }
  if (preamble.join("").length > 40) fileWarnings.push("开头有一段没有题号的文字，没有计入题目。");
  let filled = 0;
  const drafts = blocks.map((block, index) => {
    const parsed = parseBlock(block.lines, index);
    const fromKey = parsed.answerText.trim() ? "" : (answerKeys.get(`${block.chapter}#${block.number}`) ?? "");
    if (fromKey) filled += 1;
    const chapterName = parsed.chapter || (block.chapter ? prettyChapter(block.chapter) : "");
    const answered =
      !fromKey && chapterName === parsed.chapter
        ? parsed
        : draftBase({
            ...parsed,
            include: true,
            answerText: parsed.answerText.trim() || fromKey,
            chapter: chapterName,
          });
    return promoteFillIn(answered);
  });
  if (filled > 0) fileWarnings.push(`已按章节后的答案表填上 ${filled} 道题的答案，题型也按选项和答案判断了。`);
  return { format: "text", bankName: "", drafts, fileWarnings };
}

export function parseImport(text: string, hint: "auto" | "json" | "csv" | "text" = "auto"): ImportParse {
  const format = hint === "auto" ? detectFormat(text) : hint;
  if (format === "json") return parseJson(text);
  if (format === "csv") return { kind: "questions", result: parseCsv(text) };
  return { kind: "questions", result: parseText(text) };
}

export function revalidateDraft(draft: ImportDraft): ImportDraft {
  const checked = withWarnings({ ...draft, include: true, warnings: [] });
  return { ...checked, include: draft.include };
}

export const JSON_TEMPLATE = `{
  "name": "我的题库",
  "questions": [
    {
      "type": "single",
      "stem": "发病率的分子是？",
      "options": ["新发病例数", "现患病例数", "死亡人数", "治愈人数"],
      "answer": "A",
      "explanation": "发病率只计入观察期内的新病例。",
      "chapter": "流行病学",
      "tags": ["发病率"]
    },
    {
      "type": "multiple",
      "stem": "传染病流行的基本环节包括？",
      "options": ["传染源", "传播途径", "易感人群", "病死率"],
      "answer": ["A", "B", "C"],
      "explanation": "流行过程由传染源、传播途径和易感人群构成。",
      "chapter": "传染病",
      "tags": ["流行过程"]
    },
    {
      "type": "blank",
      "stem": "标准正态分布的均数是____，标准差是____。",
      "answer": ["0|零", "1|一"],
      "explanation": "标准正态分布记为 N(0, 1)。同义答案用 | 分开。",
      "chapter": "卫生统计",
      "tags": ["正态分布"]
    }
  ]
}
`;

export const CSV_TEMPLATE = `\uFEFF题型,题干,选项,答案,解析,章节,考点
单选,发病率的分子是？,A. 新发病例数|B. 现患病例数|C. 死亡人数|D. 治愈人数,A,发病率只计入观察期内的新病例。,流行病学,发病率
多选,传染病流行的基本环节包括？,A. 传染源|B. 传播途径|C. 易感人群|D. 病死率,"A,C,B",流行过程由三个基本环节构成。,传染病,流行过程
填空,标准正态分布的均数是____，标准差是____。,,0|零；1|一,标准正态分布记为 N(0，1)。同义答案用 | 分开。,卫生统计,正态分布
`;

export const TSV_TEMPLATE = `\uFEFF题型\t题干\t选项\t答案\t解析\t章节\t考点
单选\t发病率的分子是？\tA. 新发病例数|B. 现患病例数|C. 死亡人数|D. 治愈人数\tA\t发病率只计入观察期内的新病例。\t流行病学\t发病率
填空\t标准正态分布的均数是____，标准差是____。\t\t0|零；1|一\t同义答案用 | 分开，两个空用分号分开。\t卫生统计\t正态分布
`;

export const TEXT_GUIDE = `1. 某地某年新发某病 400 例，年平均人口 20 万。发病率的分子是？
A. 新发病例数
B. 现患病例数
C. 死亡人数
D. 治愈人数
答案：A
解析：发病率的分子只计入该期间的新病例。
章节：流行病学
考点：发病率

2、传染病流行过程的基本环节包括
A、传染源
B、传播途径
C、易感人群
D、病死率
答案：A,C,B
解析：三个环节缺一不可。病死率不是流行环节。
题型：多选题
考点：流行过程

（3）标准正态分布的均数是____，标准差是____。
答案：0|零；1|一
解析：记为 N(0,1)。一个空里的同义答案用 | 或 / 分开，多个空用中文分号分开。
章节：卫生统计
`;
