import { uid, type KnowledgePoint } from "./types";

export interface ParsedKnowledgeResult {
  format: "markdown" | "json" | "csv" | "text";
  deckName?: string;
  items: KnowledgePoint[];
  warnings: string[];
}

export const KNOWLEDGE_MD_TEMPLATE = `# 第一章 基础概念

## 线粒体的核心功能
线粒体是细胞进行{{有氧呼吸}}的主要场所，通过氧化磷酸化合成{{ATP}}，具有双层膜结构并含少量环状 DNA。
口诀：双膜自DNA，供能动力厂
标签：细胞器, 重点

## 核糖体的结构与功能
由 {{rRNA}} 和蛋白质组成，是细胞内合成{{蛋白质}}的场所，属于{{无膜}}细胞器。
标签：细胞器
`;

export const KNOWLEDGE_JSON_TEMPLATE = JSON.stringify(
  {
    name: "我的知识点资料",
    items: [
      {
        title: "主动运输的特点",
        content: "逆浓度梯度运输，需要{{载体蛋白}}协助，并消耗{{ATP}}能量。",
        chapter: "跨膜运输",
        tags: ["高频", "机制"],
        tip: "逆浓度 + 载体 + 耗能",
      },
    ],
  },
  null,
  2,
);

function parseTags(raw: string): string[] {
  return raw
    .split(/[,，、;；\s]+/)
    .map((item) => item.replace(/^#/, "").trim())
    .filter(Boolean);
}

function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  return rows;
}

function tryParseJson(raw: string): ParsedKnowledgeResult | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    let deckName: string | undefined;
    let list: unknown[] = [];

    if (Array.isArray(parsed)) {
      list = parsed;
    } else if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      if (typeof obj.name === "string" && obj.name.trim()) deckName = obj.name.trim();
      if (Array.isArray(obj.items)) list = obj.items;
      else if (Array.isArray(obj.notes)) list = obj.notes;
      else if (Array.isArray(obj.cards)) list = obj.cards;
      else return null;
    } else {
      return null;
    }

    const items: KnowledgePoint[] = [];
    const warnings: string[] = [];
    list.forEach((entry, idx) => {
      if (!entry || typeof entry !== "object") return;
      const rec = entry as Record<string, unknown>;
      const title = String(rec.title ?? rec.front ?? rec.question ?? rec.term ?? "").trim();
      const content = String(rec.content ?? rec.back ?? rec.answer ?? rec.definition ?? "").trim();
      if (!title && !content) {
        warnings.push(`第 ${idx + 1} 条缺少标题与内容，已跳过。`);
        return;
      }
      const chapter = String(rec.chapter ?? rec.category ?? "").trim();
      const tip = String(rec.tip ?? rec.mnemonic ?? rec.hint ?? "").trim() || undefined;
      const tags = Array.isArray(rec.tags)
        ? rec.tags.map((t) => String(t).trim()).filter(Boolean)
        : typeof rec.tags === "string"
          ? parseTags(rec.tags)
          : [];
      items.push({
        id: typeof rec.id === "string" && rec.id.trim() ? rec.id.trim() : uid("kp"),
        title: title || content.slice(0, 28),
        content: content || title,
        chapter,
        tags,
        tip,
      });
    });

    return { format: "json", deckName, items, warnings };
  } catch {
    return null;
  }
}

function tryParseDelimited(raw: string): ParsedKnowledgeResult | null {
  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => line.trim().length > 0);
  if (lines.length < 1) return null;

  const first = lines[0]!;
  const hasTabs = first.includes("\t");
  const hasCommas = !hasTabs && (first.match(/,/g)?.length ?? 0) >= 1;
  if (!hasTabs && !hasCommas) return null;

  // Avoid mistaking Markdown/prose with commas for CSV
  if (!hasTabs && (/^#{1,3}\s+/.test(first) || lines.some((l) => /^#{1,3}\s+/.test(l)))) {
    return null;
  }

  const delimiter = hasTabs ? "\t" : ",";
  const rows = parseCsvRows(raw, delimiter);
  if (rows.length === 0) return null;

  const header = rows[0]!.map((cell) => cell.toLowerCase().trim());
  const titleHeaders = ["title", "front", "term", "标题", "知识点", "问题", "正面"];
  const contentHeaders = ["content", "back", "definition", "answer", "内容", "答案", "解析", "背面"];
  const chapterHeaders = ["chapter", "category", "章节", "分类"];
  const tagHeaders = ["tags", "tag", "标签"];
  const tipHeaders = ["tip", "hint", "mnemonic", "口诀", "助记", "提示"];

  const hasHeader =
    header.some((h) => titleHeaders.includes(h)) && header.some((h) => contentHeaders.includes(h));

  if (!hasHeader && !hasTabs) {
    // Plain CSV without header is too ambiguous with normal Chinese prose; require >=2 rows with consistent 2+ columns
    if (rows.length < 2 || rows.some((r) => r.length < 2 || r.length > 6)) return null;
  }

  const idxTitle = hasHeader ? header.findIndex((h) => titleHeaders.includes(h)) : 0;
  const idxContent = hasHeader ? header.findIndex((h) => contentHeaders.includes(h)) : 1;
  const idxChapter = hasHeader ? header.findIndex((h) => chapterHeaders.includes(h)) : 2;
  const idxTags = hasHeader ? header.findIndex((h) => tagHeaders.includes(h)) : 3;
  const idxTip = hasHeader ? header.findIndex((h) => tipHeaders.includes(h)) : 4;

  const dataRows = hasHeader ? rows.slice(1) : rows;
  const items: KnowledgePoint[] = [];
  for (const row of dataRows) {
    const title = (row[idxTitle] ?? "").trim();
    const content = (row[idxContent] ?? "").trim();
    if (!title && !content) continue;
    items.push({
      id: uid("kp"),
      title: title || content.slice(0, 28),
      content: content || title,
      chapter: idxChapter >= 0 ? (row[idxChapter] ?? "").trim() : "",
      tags: idxTags >= 0 && row[idxTags] ? parseTags(row[idxTags]!) : [],
      tip: idxTip >= 0 && row[idxTip]?.trim() ? row[idxTip]!.trim() : undefined,
    });
  }

  if (items.length === 0) return null;
  return { format: "csv", items, warnings: [] };
}

function parseMarkdownHeadings(raw: string): ParsedKnowledgeResult | null {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const hasCardHeading = lines.some((line) => /^#{2,3}\s+\S/.test(line.trim()));
  if (!hasCardHeading) return null;

  let currentChapter = "";
  let deckName: string | undefined;
  let currentTitle = "";
  let bodyLines: string[] = [];
  let currentTip = "";
  let currentTags: string[] = [];
  const items: KnowledgePoint[] = [];

  const flush = () => {
    const title = currentTitle.trim();
    const content = bodyLines.join("\n").trim();
    if (title || content) {
      items.push({
        id: uid("kp"),
        title: title || content.slice(0, 28),
        content: content || title,
        chapter: currentChapter,
        tags: currentTags,
        tip: currentTip.trim() || undefined,
      });
    }
    currentTitle = "";
    bodyLines = [];
    currentTip = "";
    currentTags = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const h1 = trimmed.match(/^#\s+(.+)$/);
    if (h1) {
      flush();
      const heading = h1[1]!.trim();
      if (!deckName) deckName = heading;
      currentChapter = heading;
      continue;
    }
    const h2 = trimmed.match(/^#{2,3}\s+(.+)$/);
    if (h2) {
      flush();
      currentTitle = h2[1]!.trim();
      continue;
    }
    if (!currentTitle) continue;

    const tipMatch = trimmed.match(/^(?:口诀|助记|提示|Tip|Hint)\s*[:：]\s*(.+)$/i);
    if (tipMatch) {
      currentTip = tipMatch[1]!.trim();
      continue;
    }
    const tagMatch = trimmed.match(/^(?:标签|Tags?)\s*[:：]\s*(.+)$/i);
    if (tagMatch) {
      currentTags = [...new Set([...currentTags, ...parseTags(tagMatch[1]!)])];
      continue;
    }
    const chapterMatch = trimmed.match(/^(?:章节|分类|Chapter)\s*[:：]\s*(.+)$/i);
    if (chapterMatch) {
      currentChapter = chapterMatch[1]!.trim();
      continue;
    }
    bodyLines.push(line);
  }
  flush();

  if (items.length === 0) return null;
  return { format: "markdown", deckName, items, warnings: [] };
}

function parsePlainText(raw: string): ParsedKnowledgeResult {
  const normalized = raw.replace(/\r\n/g, "\n").trim();
  const items: KnowledgePoint[] = [];
  const warnings: string[] = [];

  if (!normalized) return { format: "text", items, warnings: ["内容为空。"] };

  // Check if Q:/A: or 问：/答： blocks exist
  const qaBlocks = normalized.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  let currentChapter = "";

  for (const block of qaBlocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    // Single heading line like "# 第一章" or "【第一章】"
    if (lines.length === 1 && (/^#\s+/.test(lines[0]!) || /^【[^】]+】$/.test(lines[0]!))) {
      currentChapter = lines[0]!.replace(/^#\s+/, "").replace(/^【|】$/g, "").trim();
      continue;
    }

    // Check Q/A style block
    const qMatch = lines[0]!.match(/^(?:Q|问|题目|知识点)\s*[:：]\s*(.+)$/i);
    if (qMatch && lines.length >= 2) {
      const rest = lines.slice(1);
      const ansLines: string[] = [];
      let tip: string | undefined;
      let tags: string[] = [];
      for (const l of rest) {
        const tMatch = l.match(/^(?:口诀|助记|提示)\s*[:：]\s*(.+)$/);
        if (tMatch) {
          tip = tMatch[1]!.trim();
          continue;
        }
        const gMatch = l.match(/^(?:标签|Tags?)\s*[:：]\s*(.+)$/i);
        if (gMatch) {
          tags = parseTags(gMatch[1]!);
          continue;
        }
        ansLines.push(l.replace(/^(?:A|答|内容|解析)\s*[:：]\s*/i, ""));
      }
      items.push({
        id: uid("kp"),
        title: qMatch[1]!.trim(),
        content: ansLines.join("\n").trim() || qMatch[1]!.trim(),
        chapter: currentChapter,
        tags,
        tip,
      });
      continue;
    }

    // Check if every line in the block is a compact "Term :: Definition" or "Term：Definition"
    const allLinePairs = lines.every((l) => /^.+?(?:::|：|\s-\s).+$/.test(l));
    if (allLinePairs) {
      for (const l of lines) {
        const sep = l.match(/^(.+?)(?:::|：|\s-\s)(.+)$/);
        if (!sep) continue;
        const title = sep[1]!.replace(/^[\d一二三四五六七八九十]+[.、)\s]+/, "").trim();
        const content = sep[2]!.trim();
        if (title && content) {
          items.push({ id: uid("kp"), title, content, chapter: currentChapter, tags: [] });
        }
      }
      continue;
    }

    // Otherwise treat first line as title and remaining lines as content
    if (lines.length >= 2) {
      const title = lines[0]!.replace(/^[-*•\d.、)\s]+/, "").trim();
      const content = lines.slice(1).join("\n").trim();
      items.push({ id: uid("kp"), title, content, chapter: currentChapter, tags: [] });
    } else {
      const line = lines[0]!.replace(/^[-*•]\s*/, "").trim();
      items.push({ id: uid("kp"), title: line.slice(0, 24) + (line.length > 24 ? "…" : ""), content: line, chapter: currentChapter, tags: [] });
    }
  }

  return { format: "text", items, warnings };
}

export function parseKnowledgeImport(raw: string): ParsedKnowledgeResult {
  const trimmed = raw.trim();
  if (!trimmed) return { format: "text", items: [], warnings: ["请粘贴学习资料或选择文件。"] };

  const jsonRes = tryParseJson(trimmed);
  if (jsonRes && jsonRes.items.length > 0) return jsonRes;

  const mdRes = parseMarkdownHeadings(trimmed);
  if (mdRes && mdRes.items.length > 0) return mdRes;

  const csvRes = tryParseDelimited(trimmed);
  if (csvRes && csvRes.items.length > 0) return csvRes;

  return parsePlainText(trimmed);
}

/** Splits content by `{{cloze}}` markers into alternating text/blank segments. */
export interface ClozeSegment {
  kind: "text" | "blank";
  text: string;
  index: number;
}

export function splitClozeSegments(content: string): ClozeSegment[] {
  const regex = /\{\{([^{}]+)\}\}/g;
  const segments: ClozeSegment[] = [];
  let lastIndex = 0;
  let blankIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: "text", text: content.slice(lastIndex, match.index), index: -1 });
    }
    segments.push({ kind: "blank", text: match[1]!.trim(), index: blankIndex });
    blankIndex += 1;
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < content.length) {
    segments.push({ kind: "text", text: content.slice(lastIndex), index: -1 });
  }
  return segments;
}

export function hasClozeBlanks(content: string): boolean {
  return /\{\{[^{}]+\}\}/.test(content);
}
