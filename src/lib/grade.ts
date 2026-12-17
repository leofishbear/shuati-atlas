const OPERATORS = new Set(["+", "-", "±", "×", "*", "÷", "=", ">", "<"]);

function isIgnorablePunct(ch: string): boolean {
  return /[.,;:!?、，。；：！？·…~^_|\\/'"`()[\]{}<>《》「」『』“”‘’＋+±×*÷＝=°℃％%]/.test(ch);
}

/** Ignore surrounding space, full/half-width forms, case, and punctuation that is not a number or an operator answer. */
export function normalizeAnswer(raw: string): string {
  const compact = raw.trim().normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  if (OPERATORS.has(compact)) return compact;
  let out = "";
  for (let i = 0; i < compact.length; i += 1) {
    const ch = compact[i] ?? "";
    if (!isIgnorablePunct(ch)) {
      out += ch;
      continue;
    }
    if (ch === "." || ch === ",") {
      const prev = compact[i - 1];
      const next = compact[i + 1];
      if (prev && next && /\d/.test(prev) && /\d/.test(next)) out += ".";
    }
  }
  return out;
}

/** Split synonyms on `|`, or on `/` when it is not a numeric fraction such as 1/2. */
export function splitSynonyms(raw: string): string[] {
  const text = raw.trim();
  if (!text) return [];
  const parts: string[] = [];
  let buf = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? "";
    if (ch === "|" || ch === "｜") {
      parts.push(buf);
      buf = "";
      continue;
    }
    if (ch === "/" || ch === "／") {
      const prev = buf.trim();
      const rest = text.slice(i + 1);
      const next = rest.split(/[|｜/／]/)[0]?.trim() ?? "";
      const fraction = /^\d+$/.test(prev) && /^\d+$/.test(next);
      if (!fraction && prev && next) {
        parts.push(buf);
        buf = "";
        continue;
      }
    }
    buf += ch;
  }
  parts.push(buf);
  const cleaned = parts.map((part) => part.trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned : [text];
}

export function splitBlankParts(raw: string, blankCount: number): string[] {
  const text = raw.trim();
  if (!text) return [];
  if (blankCount <= 1) return [text];
  const candidates = [
    text.split(/[；;]/).map((part) => part.trim()).filter(Boolean),
    text.split(/\n+/).map((part) => part.trim()).filter(Boolean),
    text.split(/、/).map((part) => part.trim()).filter(Boolean),
    text.split(/[|｜]/).map((part) => part.trim()).filter(Boolean),
  ];
  const exact = candidates.find((parts) => parts.length === blankCount);
  if (exact) return exact;
  const multi = candidates.find((parts) => parts.length > 1);
  return multi ?? [text];
}

export function gradeChoice(selected: string[], answer: string[]): boolean {
  const want = [...answer].map((letter) => letter.toUpperCase()).sort();
  const got = [...new Set(selected.map((letter) => letter.toUpperCase()))].sort();
  if (want.length !== got.length) return false;
  return want.every((letter, index) => letter === got[index]);
}

export function gradeBlanks(user: string[], accepts: string[][]): { correct: boolean; perBlank: boolean[] } {
  const perBlank = accepts.map((synonyms, index) => {
    const given = normalizeAnswer(user[index] ?? "");
    if (!given) return false;
    return synonyms.some((synonym) => normalizeAnswer(synonym) === given);
  });
  const correct = accepts.length > 0 && perBlank.length === accepts.length && perBlank.every(Boolean);
  return { correct, perBlank };
}

export function parseChoiceLetters(raw: string, optionCount: number): string[] | null {
  const normalized = raw.normalize("NFKC").trim().toUpperCase();
  if (!normalized) return null;
  if (/[\u3400-\u9fff]/.test(normalized)) return null;
  const leftover = normalized.replace(/[A-H]/g, "").replace(/[\s,，、;；/／.|]/g, "");
  if (leftover.length > 0) return null;
  const found = normalized.match(/[A-H]/g);
  if (!found || found.length === 0) return null;
  const unique: string[] = [];
  for (const letter of found) {
    if (!unique.includes(letter)) unique.push(letter);
  }
  if (optionCount > 0 && unique.some((letter) => letter.charCodeAt(0) - 65 >= optionCount)) {
    return unique;
  }
  return unique;
}
