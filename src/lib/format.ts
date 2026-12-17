import type { MasteryStatus, QuestionType } from "./types";

export const TYPE_LABEL: Record<QuestionType, string> = {
  single: "单选",
  multiple: "多选",
  blank: "填空",
};

export const STATUS_LABEL: Record<MasteryStatus, string> = {
  new: "未刷",
  practicing: "练习中",
  wrong: "错题",
  due: "待复习",
  mastered: "已掌握",
};

export function formatPercent(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return "—";
  return `${Math.round(rate * 100)}%`;
}

export function formatWhen(ts?: number): string {
  if (!ts) return "尚未安排";
  const date = new Date(ts);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
}

export function formatDayLabel(ts: number): string {
  const date = new Date(ts);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export function letterOf(index: number): string {
  return String.fromCharCode(65 + index);
}

export function clampCount(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function searchHaystack(parts: Array<string | undefined>): string {
  return parts
    .filter((part): part is string => Boolean(part))
    .join("\n")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s，。；：、,.!！？?（）()【】[\]_]/g, "");
}
