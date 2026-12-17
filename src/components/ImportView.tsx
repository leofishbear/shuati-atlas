"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { serializeBackup } from "@/lib/backup";
import { downloadText, TYPE_LABEL } from "@/lib/format";
import {
  CSV_TEMPLATE,
  JSON_TEMPLATE,
  TEXT_GUIDE,
  TSV_TEMPLATE,
  materialize,
  parseImport,
  revalidateDraft,
  type ImportDraft,
} from "@/lib/parse";
import type { Question, QuestionType } from "@/lib/types";
import { extractPdfText } from "@/lib/pdf";
import { uid } from "@/lib/types";
import { useAtlas } from "./AtlasProvider";

type Hint = "auto" | "json" | "csv" | "text";

export function ImportView() {
  const router = useRouter();
  const { ready, state, activeBank, actions } = useAtlas();
  const [hint, setHint] = useState<Hint>("auto");
  const [raw, setRaw] = useState("");
  const [drafts, setDrafts] = useState<ImportDraft[] | null>(null);
  const [fileWarnings, setFileWarnings] = useState<string[]>([]);
  const [formatLabel, setFormatLabel] = useState("");
  const [backupPayload, setBackupPayload] = useState<unknown>(null);
  const [bankMode, setBankMode] = useState<"new" | "append">("new");
  const [bankName, setBankName] = useState("");
  const [message, setMessage] = useState("");
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState(false);

  const counts = useMemo(() => {
    const tally = { single: 0, multiple: 0, blank: 0, included: 0 };
    for (const draft of drafts ?? []) {
      tally[draft.type] += 1;
      if (draft.include) tally.included += 1;
    }
    return tally;
  }, [drafts]);

  if (!ready || !state) {
    return (
      <div className="loading-copy">
        <p className="kicker">入库</p>
        <h1>导入题库</h1>
        <p className="deck">正在准备导入。</p>
      </div>
    );
  }

  function applyText(text: string, nextHint: Hint, source?: { label?: string; warnings?: string[]; bankName?: string; commit?: boolean }) {
    const parsed = parseImport(text, nextHint);
    setMessage("");
    if (parsed.kind === "backup") {
      setBackupPayload(parsed.payload);
      setDrafts(null);
      setFileWarnings(["识别为刷题图鉴备份。可以选择合并，或用它覆盖这台浏览器里的全部题库和进度。"]);
      setFormatLabel("备份");
      return;
    }
    setBackupPayload(null);
    setFileWarnings([...(source?.warnings ?? []), ...parsed.result.fileWarnings]);
    setFormatLabel(source?.label ?? (parsed.result.format === "json" ? "JSON" : parsed.result.format === "csv" ? "CSV / TSV" : "纯文本"));
    const title = source?.bankName?.trim() || parsed.result.bankName || bankName;
    if (title) setBankName(title);
    if (source?.commit) {
      place(parsed.result.drafts, title, "new");
      return;
    }
    setDrafts(parsed.result.drafts);
  }

  function place(list: ImportDraft[], name: string, target: "new" | "append") {
    const ready: Question[] = [];
    const held: ImportDraft[] = [];
    for (const draft of list) {
      if (!draft.include) {
        held.push(draft);
        continue;
      }
      const built = materialize(draft, uid("q"));
      if (!built.question) held.push({ ...draft, warnings: built.warnings, include: true });
      else ready.push(built.question);
    }
    const title = name.trim() || "导入的题库";
    if (ready.length === 0) {
      setDrafts(list);
      setMessage("这些题还不能入库。看一下每题下面的提示，改完再点导入。");
      return;
    }
    const append = target === "append" && activeBank;
    if (append) actions.importQuestions(activeBank.id, ready);
    else actions.importNewBank(title, ready);
    setBankName(title);
    setBankMode("append");
    setRaw("");
    if (held.length === 0) {
      router.push("/");
      return;
    }
    setDrafts(held);
    setMessage(`已导入 ${ready.length} 题到「${append ? activeBank.name : title}」。还有 ${held.length} 题没放进去。`);
  }

  async function readFile(file: File) {
    const name = file.name.toLowerCase();
    if (name.endsWith(".pdf") || file.type === "application/pdf") {
      setReading(true);
      setMessage("");
      try {
        const extracted = await extractPdfText(await file.arrayBuffer());
        setRaw(extracted.text);
        setHint("text");
        const title = file.name.replace(/\.[^.]+$/, "").trim();
        applyText(extracted.text, "text", { label: "PDF", warnings: extracted.warnings, bankName: title, commit: true });
      } catch (error) {
        setDrafts(null);
        setBackupPayload(null);
        setMessage(error instanceof Error ? error.message : "这份 PDF 没能读出来。");
      } finally {
        setReading(false);
      }
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      setRaw(text);
      const nextHint: Hint = name.endsWith(".json") ? "json" : name.endsWith(".csv") || name.endsWith(".tsv") ? "csv" : name.endsWith(".md") || name.endsWith(".txt") ? "text" : hint;
      setHint(nextHint === hint ? hint : nextHint);
      applyText(text, nextHint, { bankName: file.name.replace(/\.[^.]+$/, "").trim(), commit: true });
    };
    reader.readAsText(file, "utf-8");
  }

  function updateDraft(key: string, recipe: (draft: ImportDraft) => ImportDraft) {
    setDrafts((current) => current?.map((draft) => (draft.key === key ? revalidateDraft(recipe(draft)) : draft)) ?? null);
  }

  function commitQuestions() {
    if (!drafts) return;
    if (drafts.every((draft) => !draft.include)) {
      setMessage("还没有勾选要导入的题。");
      return;
    }
    place(drafts, bankName, bankMode);
  }

  return (
    <>
      <header className="page-head">
        <p className="kicker">入库</p>
        <h1>导入题库</h1>
        <p className="deck">选中 JSON、CSV、TSV、纯文本或 PDF 后，能识别的题会直接入库。整库备份会连错题、笔记和复习进度一起带走。</p>
      </header>

      <section className="panel">
        <h2>格式</h2>
        <div className="seg" role="group" aria-label="导入格式">
          {(
            [
              ["auto", "自动识别"],
              ["json", "JSON"],
              ["csv", "CSV / TSV"],
              ["text", "纯文本"],
            ] as const
          ).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={hint === value} onClick={() => setHint(value)}>
              {label}
            </button>
          ))}
        </div>
        <div className="template-row">
          <button type="button" className="btn-ghost btn-small" onClick={() => downloadText("刷题图鉴-模板.json", JSON_TEMPLATE, "application/json")}>
            下载 JSON 模板
          </button>
          <button type="button" className="btn-ghost btn-small" onClick={() => downloadText("刷题图鉴-模板.csv", CSV_TEMPLATE, "text/csv;charset=utf-8")}>
            下载 CSV 模板
          </button>
          <button type="button" className="btn-ghost btn-small" onClick={() => downloadText("刷题图鉴-模板.tsv", TSV_TEMPLATE, "text/tab-separated-values;charset=utf-8")}>
            下载 TSV 模板
          </button>
        </div>
        <div className="guide-grid">
          <div>
            <h3>JSON</h3>
            <p>顶层可以是题目数组，或 <code>{`{ "name", "questions" }`}</code>。题型用 single / multiple / blank，或中文「单选 / 多选 / 填空」。填空答案写成数组，一个空一个元素，同义答案用 |。</p>
          </div>
          <div>
            <h3>CSV / TSV</h3>
            <p>表头认「题型、题干、选项、答案、解析、章节、考点」。选项用 | 分开。文件可以带 UTF-8 BOM。没有表头时按这个列序读取。</p>
          </div>
          <div>
            <h3>纯文本</h3>
            <p>题号支持 1. 、1、和（1），选项支持 A. 和 A、。章节末尾的「1-10 BCCDB」会自动对上题号。题干里的 ____ 或 —— 如果要填的是一个词，就按填空，答案用正确选项的文字；选项是一整句时仍是单选。PDF 先抽出文字再认题。</p>
          </div>
        </div>
        <details>
          <summary>看一段可直接粘贴的例题</summary>
          <pre className="guide-pre">{TEXT_GUIDE}</pre>
        </details>
      </section>

      <div
        className={over ? "dropzone is-over" : "dropzone"}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          const file = event.dataTransfer.files[0];
          if (file) readFile(file);
        }}
      >
        <p>{reading ? "正在读取并导入…" : "选择 .json、.csv、.tsv、.txt、.md 或 .pdf，选中后直接入库。电脑上也可以把文件拖到这里。"}</p>
        <label className="btn-ghost btn-small">
          选择文件
          <input
            type="file"
            accept=".json,.csv,.tsv,.txt,.md,.pdf,text/plain,application/json,application/pdf"
            disabled={reading}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void readFile(file);
            }}
          />
        </label>
      </div>

      <label className="field">
        <span>或直接粘贴</span>
        <textarea value={raw} onChange={(event) => setRaw(event.target.value)} rows={8} placeholder="把题目或 JSON 粘在这里" />
      </label>
      <button type="button" className="btn" onClick={() => applyText(raw, hint, { commit: true })}>
        导入
      </button>

      {fileWarnings.length > 0 ? (
        <ul className="warn-list">
          {fileWarnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}
      {message ? (
        <p className="form-error" role="alert">
          {message}
        </p>
      ) : null}

      {backupPayload ? (
        <section className="panel">
          <h2>备份</h2>
          <div className="page-actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                const error = actions.importBackup(backupPayload, "merge");
                setMessage(error ?? "已合并到现有题库。");
                if (!error) router.push("/");
              }}
            >
              合并到现有题库
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={() => {
                const error = actions.importBackup(backupPayload, "replace");
                setMessage(error ?? "已用备份覆盖本地题库和进度。");
                if (!error) router.push("/");
              }}
            >
              覆盖全部
            </button>
          </div>
        </section>
      ) : null}

      {drafts ? (
        <section className="preview">
          <div className="import-bar">
            <div className="result-head">
              <strong>
                {formatLabel} · 还有 {drafts.length} 题
              </strong>
              <span className="num">
                单选 {counts.single} · 多选 {counts.multiple} · 填空 {counts.blank}
              </span>
            </div>
            <button type="button" className="btn" onClick={commitQuestions}>
              导入 {counts.included} 题
            </button>
            <div className="page-actions">
              <button type="button" className="btn-ghost btn-small" onClick={() => setDrafts(drafts.map((draft) => ({ ...draft, include: draft.warnings.length === 0 })))}>
                只保留没有警告的题
              </button>
              <button type="button" className="btn-ghost btn-small" onClick={() => setDrafts(drafts.map((draft) => ({ ...draft, include: true })))}>
                全部勾选
              </button>
            </div>
          </div>
          <ol className="preview-list">
            {drafts.map((draft, index) => (
              <li key={draft.key} className="preview-card">
                <div className="preview-top">
                  <label className="include-toggle">
                    <input
                      type="checkbox"
                      checked={draft.include}
                      aria-label={`包含第 ${index + 1} 题`}
                      onChange={(event) => {
                        const include = event.target.checked;
                        setDrafts((current) => current?.map((item) => (item.key === draft.key ? { ...item, include } : item)) ?? null);
                      }}
                    />
                    包含
                  </label>
                  <span className="num">{String(index + 1).padStart(2, "0")}</span>
                  <select
                    value={draft.type}
                    aria-label="题型"
                    onChange={(event) => updateDraft(draft.key, (item) => ({ ...item, type: event.target.value as QuestionType }))}
                  >
                    <option value="single">单选</option>
                    <option value="multiple">多选</option>
                    <option value="blank">填空</option>
                  </select>
                  <span className="type-pill">{TYPE_LABEL[draft.type]}</span>
                </div>
                <label className="field">
                  <span>题干</span>
                  <textarea value={draft.stem} rows={2} onChange={(event) => updateDraft(draft.key, (item) => ({ ...item, stem: event.target.value }))} />
                </label>
                {draft.type !== "blank" ? (
                  <label className="field">
                    <span>选项，每行一个</span>
                    <textarea
                      value={draft.options.join("\n")}
                      rows={3}
                      onChange={(event) =>
                        updateDraft(draft.key, (item) => ({ ...item, options: event.target.value.split(/\n/) }))
                      }
                    />
                  </label>
                ) : null}
                <label className="field">
                  <span>{draft.type === "blank" ? "答案。多空用；，同义用 |" : "答案字母"}</span>
                  <input value={draft.answerText} onChange={(event) => updateDraft(draft.key, (item) => ({ ...item, answerText: event.target.value }))} />
                </label>
                <div className="split-fields">
                  <label className="field">
                    <span>章节</span>
                    <input value={draft.chapter} onChange={(event) => updateDraft(draft.key, (item) => ({ ...item, chapter: event.target.value }))} />
                  </label>
                  <label className="field">
                    <span>考点</span>
                    <input value={draft.tagsText} onChange={(event) => updateDraft(draft.key, (item) => ({ ...item, tagsText: event.target.value }))} />
                  </label>
                </div>
                {draft.warnings.length > 0 ? (
                  <ul className="warn-list">
                    {draft.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="diff-note">没有警告。</p>
                )}
              </li>
            ))}
          </ol>
          <div className="panel">
            <h2>保存到</h2>
            <div className="seg" role="group" aria-label="导入目标">
              <button type="button" aria-pressed={bankMode === "new" || !activeBank} onClick={() => setBankMode("new")}>
                新建题库
              </button>
              {activeBank ? (
                <button type="button" aria-pressed={bankMode === "append"} onClick={() => setBankMode("append")}>
                  追加到「{activeBank.name}」
                </button>
              ) : null}
            </div>
            {bankMode === "new" ? (
              <label className="field">
                <span>新题库名称</span>
                <input value={bankName} onChange={(event) => setBankName(event.target.value)} placeholder="导入的题库" />
              </label>
            ) : null}
            <button type="button" className="btn" onClick={commitQuestions}>
              导入 {counts.included} 题
            </button>
          </div>
        </section>
      ) : null}

      <section className="panel">
        <h2>整库备份</h2>
        <p className="deck">导出的 JSON 包含全部题库、作答、错因、笔记和复习时间。导入时可以选择合并或覆盖。</p>
        <button
          type="button"
          className="btn"
          onClick={() => downloadText(`刷题图鉴备份-${new Date().toISOString().slice(0, 10)}.json`, serializeBackup(state), "application/json")}
        >
          导出备份
        </button>
      </section>
    </>
  );
}
