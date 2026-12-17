const CJK = /[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]/;

export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  eol: boolean;
}

function glue(prev: string, next: string, gap: number, size: number): string {
  if (!prev) return next;
  if (/\s$/.test(prev) || /^\s/.test(next)) return next;
  if (gap > size * 2.4) return `\n${next}`;
  const tail = prev.slice(-1);
  const head = next.slice(0, 1);
  if (gap > size * 0.45 && !(CJK.test(tail) && CJK.test(head))) return ` ${next}`;
  if (gap > size * 0.9) return ` ${next}`;
  return next;
}

/** Rebuild reading order from PDF text positions, then split options onto their own lines. */
export function layoutTextItems(items: PdfTextItem[]): string {
  const rows = items.filter((item) => item.str).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: PdfTextItem[][] = [];
  for (const item of rows) {
    const line = lines[lines.length - 1];
    const anchor = line?.[0];
    const size = Math.max(item.height, anchor?.height ?? 0, 8);
    const previous = line?.[line.length - 1];
    const sameLine = Boolean(anchor && previous && !previous.eol && Math.abs(anchor.y - item.y) <= size * 0.45);
    if (sameLine && line) line.push(item);
    else lines.push([item]);
  }
  const raw = lines
    .map((line) => {
      const ordered = [...line].sort((a, b) => a.x - b.x);
      let text = "";
      let cursor = Number.NEGATIVE_INFINITY;
      for (const item of ordered) {
        const size = Math.max(item.height, 8);
        text += glue(text, item.str, item.x - cursor, size);
        cursor = item.x + Math.max(item.width, 0);
      }
      return text;
    })
    .join("\n");
  return prepareExamText(raw);
}

export function prepareExamText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\u0000/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/([^\n])[ \t]+(?=[A-H][.、)）])/g, "$1\n")
    .replace(/([。；;!?！？])\s*(?=\d{1,4}[.、)）])/g, "$1\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface PdfExtract {
  text: string;
  pages: number;
  warnings: string[];
}

const PAGE_LIMIT = 40;
const BYTE_LIMIT = 25 * 1024 * 1024;

let workerSrc: Promise<string> | null = null;

function readablePdfError(error: unknown): Error {
  const name = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : "";
  if (name === "PasswordException" || /password/i.test(message)) return new Error("这个 PDF 有密码，去掉密码后再导入。");
  if (name === "InvalidPDFException") return new Error("这个文件不像一份有效的 PDF。");
  return new Error("这份 PDF 没能读出来。可以改用文本、CSV 或 JSON。");
}

/** The worker is an ES module. A host that serves .mjs as octet-stream will refuse to start it. */
async function pdfWorkerSrc(): Promise<string> {
  if (!workerSrc) {
    workerSrc = fetch("/pdfjs/pdf.worker.min.mjs")
      .then(async (response) => {
        if (!response.ok) throw new Error("missing worker");
        const bytes = await response.arrayBuffer();
        return URL.createObjectURL(new Blob([bytes], { type: "text/javascript" }));
      })
      .catch((error: unknown) => {
        workerSrc = null;
        throw error;
      });
  }
  return workerSrc;
}

export async function extractPdfText(data: ArrayBuffer): Promise<PdfExtract> {
  if (data.byteLength > BYTE_LIMIT) {
    throw new Error("PDF 超过 25MB，请先拆开或导出成文本再导入。");
  }
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = await pdfWorkerSrc();
  const task = pdfjs.getDocument({
    data: new Uint8Array(data.slice(0)),
    cMapUrl: "/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    disableFontFace: true,
    isEvalSupported: false,
    useSystemFonts: true,
  });
  try {
    const doc = await task.promise;
    const pages = Math.min(doc.numPages, PAGE_LIMIT);
    const warnings: string[] = [];
    if (doc.numPages > PAGE_LIMIT) warnings.push(`这份 PDF 有 ${doc.numPages} 页，只读取了前 ${PAGE_LIMIT} 页。`);
    const chunks: string[] = [];
    for (let pageNumber = 1; pageNumber <= pages; pageNumber += 1) {
      try {
        const page = await doc.getPage(pageNumber);
        const content = await page.getTextContent();
        const items: PdfTextItem[] = [];
        for (const item of content.items) {
          if (!("str" in item) || !item.str) continue;
          const height = Math.hypot(item.transform[2] ?? 0, item.transform[3] ?? 0) || item.height || 12;
          items.push({
            str: item.str,
            x: item.transform[4] ?? 0,
            y: item.transform[5] ?? 0,
            width: item.width || 0,
            height,
            eol: item.hasEOL === true,
          });
        }
        const text = layoutTextItems(items);
        if (text) chunks.push(text);
      } catch {
        warnings.push(`第 ${pageNumber} 页没有读出文字。`);
      }
    }
    const text = chunks.join("\n\n");
    const letters = text.replace(/\s/g, "").length;
    if (letters < 20) {
      warnings.push("几乎没有抽出文字。扫描版 PDF 选不中文字时读不出来，请换成可复制文字的 PDF，或改用文本、CSV、JSON。");
    }
    return { text, pages: doc.numPages, warnings };
  } catch (error) {
    throw readablePdfError(error);
  } finally {
    try {
      await task.destroy();
    } catch {
      /* The document is already unusable. */
    }
  }
}
