"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { decodeSyncCode, encodeSyncCode, isSyncCode, serializeBackup } from "@/lib/backup";
import { downloadText, letterOf, TYPE_LABEL } from "@/lib/format";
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
import { isActiveMistake } from "@/lib/stats";
import type { Bank, Question, QuestionProgress, QuestionType } from "@/lib/types";
import { progressKey, uid } from "@/lib/types";
import { useAtlas } from "./AtlasProvider";

type Hint = "auto" | "json" | "csv" | "text";

function buildMistakesMarkdown(bank: Bank, progress: Record<string, QuestionProgress>): string {
  const items = bank.questions
    .map((question) => ({ question, record: progress[progressKey(bank.id, question.id)] }))
    .filter(({ record }) => isActiveMistake(record));

  const lines: string[] = [
    `# ${bank.name} · 错题本`,
    "",
    `导出日期：${new Date().toISOString().slice(0, 10)} · 共 ${items.length} 题`,
    "",
  ];

  items.forEach(({ question, record }, idx) => {
    lines.push(`## ${idx + 1}. ${question.stem}`);
    lines.push("");
    const meta = [
      TYPE_LABEL[question.type],
      question.chapter,
      question.tags.map((t) => `#${t}`).join(" "),
      `错 ${record?.errorCount ?? 0} 次`,
    ].filter(Boolean);
    lines.push(`> ${meta.join(" · ")}`);
    lines.push("");

    if (question.type !== "blank" && question.options.length > 0) {
      question.options.forEach((opt, i) => {
        lines.push(`- ${letterOf(i)}. ${opt}`);
      });
      lines.push("");
      lines.push(`**答案**：${question.answer.join("、")}`);
    } else {
      const std = (question.accepts ?? question.answer.map((a) => [a]))
        .map((list, i) => `第 ${i + 1} 空：${list.join(" / ")}`)
        .join("；");
      lines.push(`**答案**：${std}`);
    }

    if (question.explanation) {
      lines.push("");
      lines.push(`**解析**：${question.explanation}`);
    }
    if (record?.errorReasons && record.errorReasons.length > 0) {
      lines.push("");
      lines.push(`**错因**：${record.errorReasons.join("、")}`);
    }
    if (record?.note) {
      lines.push("");
      lines.push(`**防踩坑笔记**：${record.note}`);
    }
    lines.push("");
  });

  return lines.join("\n");
}

export function ImportView() {
  const router = useRouter();
  const { ready, state, activeBank, cloudSync, actions } = useAtlas();
  const [hint, setHint] = useState<Hint>("auto");
  const [raw, setRaw] = useState("");
  const [cloudKeyInput, setCloudKeyInput] = useState("");
  const [showCloudKey, setShowCloudKey] = useState(false);
  const [syncInput, setSyncInput] = useState("");
  const [syncNotice, setSyncNotice] = useState("");

  useEffect(() => {
    if (cloudSync.syncKey && !cloudKeyInput) {
      setCloudKeyInput(cloudSync.syncKey);
    }
  }, [cloudSync.syncKey, cloudKeyInput]);
  const [drafts, setDrafts] = useState<ImportDraft[] | null>(null);
  const [fileWarnings, setFileWarnings] = useState<string[]>([]);
  const [formatLabel, setFormatLabel] = useState("");
  const [backupPayload, setBackupPayload] = useState<unknown>(null);
  const [bankMode, setBankMode] = useState<"new" | "append">("new");
  const [bankName, setBankName] = useState("");
  const [message, setMessage] = useState("");
  const [over, setOver] = useState(false);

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
        <h1>导入与同步</h1>
        <p className="deck">正在准备…</p>
      </div>
    );
  }

  const activeMistakeCount = activeBank
    ? activeBank.questions.filter((q) => isActiveMistake(state.progress[progressKey(activeBank.id, q.id)])).length
    : 0;

  async function applyText(text: string, nextHint: Hint) {
    setMessage("");
    if (isSyncCode(text)) {
      const decoded = await decodeSyncCode(text);
      if (!decoded) {
        setMessage("同步码解析失败，请确认复制完整。");
        return;
      }
      setBackupPayload(decoded);
      setDrafts(null);
      setFileWarnings(["识别为刷题图鉴同步码。请选择「合并到现有题库」或「覆盖全部」。"]);
      setFormatLabel("同步码");
      return;
    }
    const parsed = parseImport(text, nextHint);
    if (parsed.kind === "backup") {
      setBackupPayload(parsed.payload);
      setDrafts(null);
      setFileWarnings(["识别为刷题图鉴备份。可以选择合并，或用它覆盖这台浏览器里的全部题库和进度。"]);
      setFormatLabel("备份");
      return;
    }
    setBackupPayload(null);
    setDrafts(parsed.result.drafts);
    setFileWarnings(parsed.result.fileWarnings);
    setFormatLabel(parsed.result.format === "json" ? "JSON" : parsed.result.format === "csv" ? "CSV / TSV" : "纯文本");
    if (parsed.result.bankName) setBankName(parsed.result.bankName);
  }

  async function handleCopySyncCode() {
    if (!state) return;
    try {
      const code = await encodeSyncCode(state);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
        setSyncNotice("同步码已复制到剪贴板！切到 Safari 或电脑浏览器后粘贴导入即可。");
      } else {
        setSyncInput(code);
        setSyncNotice("已生成同步码到下方输入框，请全选复制后到目标浏览器粘贴。");
      }
    } catch {
      const code = await encodeSyncCode(state);
      setSyncInput(code);
      setSyncNotice("自动复制受限，已生成同步码到下方输入框，请手动全选复制。");
    }
  }

  async function handleParseSyncInput() {
    if (!syncInput.trim()) {
      setSyncNotice("请先粘贴从微信或另一台设备复制的同步码。");
      return;
    }
    setSyncNotice("");
    await applyText(syncInput, "auto");
  }

  function readFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      setRaw(text);
      const name = file.name.toLowerCase();
      const nextHint: Hint = name.endsWith(".json") ? "json" : name.endsWith(".csv") || name.endsWith(".tsv") ? "csv" : name.endsWith(".md") || name.endsWith(".txt") ? "text" : hint;
      setHint(nextHint === hint ? hint : nextHint);
      void applyText(text, nextHint);
    };
    reader.readAsText(file, "utf-8");
  }

  function updateDraft(key: string, recipe: (draft: ImportDraft) => ImportDraft) {
    setDrafts((current) => current?.map((draft) => (draft.key === key ? revalidateDraft(recipe(draft)) : draft)) ?? null);
  }

  function commitQuestions() {
    if (!drafts) return;
    const chosen = drafts.filter((draft) => draft.include);
    if (chosen.length === 0) {
      setMessage("还没有勾选要导入的题。");
      return;
    }
    const questions: Question[] = [];
    const blocked: string[] = [];
    chosen.forEach((draft, index) => {
      const built = materialize(draft, uid("q"));
      if (!built.question) blocked.push(`第 ${index + 1} 题：${built.warnings.join("；") || "无法入库"}`);
      else questions.push(built.question);
    });
    if (blocked.length > 0) {
      setMessage(blocked.slice(0, 4).join(" "));
      return;
    }
    if (bankMode === "append" && activeBank) actions.importQuestions(activeBank.id, questions);
    else actions.importNewBank(bankName.trim() || "导入的题库", questions);
    router.push("/");
  }

  return (
    <>
      <header className="page-head">
        <p className="kicker">入库与同步</p>
        <h1>导入与备份</h1>
        <p className="deck">支持 JSON、CSV、TSV、纯文本题库导入，也支持微信与浏览器之间一键口令同步。</p>
      </header>

      <section className="panel cloud-panel">
        <div className="cloud-head">
          <h2>云端自动同步（微信 ↔ 浏览器）</h2>
          <span className={`cloud-badge is-${cloudSync.status}`}>
            {cloudSync.status === "syncing"
              ? "同步中…"
              : cloudSync.status === "synced"
                ? "已自动同步"
                : cloudSync.status === "unconfigured"
                  ? "待绑定 KV"
                  : cloudSync.status === "error"
                    ? "同步异常"
                    : cloudSync.enabled
                      ? "已开启"
                      : "未开启"}
          </span>
        </div>
        <p className="deck tight">
          在微信和手机/电脑浏览器输入同一个自定义口令，做题、收藏与错题改动会自动同步到 Cloudflare KV，切换浏览器时自动合并最新进度。
        </p>
        <div className="sync-row">
          <input
            type={showCloudKey ? "text" : "password"}
            value={cloudKeyInput}
            onChange={(event) => setCloudKeyInput(event.target.value)}
            placeholder="输入至少 4 位同步口令（如 my-study-2026）"
            aria-label="云端同步口令"
            autoComplete="off"
          />
          <button
            type="button"
            className="text-button subtle-action"
            onClick={() => setShowCloudKey((v) => !v)}
          >
            {showCloudKey ? "隐藏" : "显示"}
          </button>
          <button
            type="button"
            className="btn btn-small"
            disabled={cloudSync.status === "syncing"}
            onClick={() => void actions.enableCloudSync(cloudKeyInput)}
          >
            {cloudSync.enabled ? "保存并立即同步" : "开启自动同步"}
          </button>
        </div>
        {cloudSync.enabled ? (
          <div className="page-actions">
            <button
              type="button"
              className="btn-ghost btn-small"
              disabled={cloudSync.status === "syncing"}
              onClick={() => void actions.syncCloudNow("smart")}
            >
              立即双向同步
            </button>
            <button
              type="button"
              className="btn-ghost btn-small"
              disabled={cloudSync.status === "syncing"}
              onClick={() => void actions.syncCloudNow("push")}
            >
              上传覆盖云端
            </button>
            <button
              type="button"
              className="btn-ghost btn-small"
              disabled={cloudSync.status === "syncing"}
              onClick={() => void actions.syncCloudNow("pull")}
            >
              从云端拉取覆盖
            </button>
            <button
              type="button"
              className="text-button subtle-action"
              onClick={() => actions.disconnectCloudSync()}
            >
              关闭同步
            </button>
          </div>
        ) : null}
        {cloudSync.message || cloudSync.lastSyncedAt > 0 ? (
          <p className="diff-note">
            {cloudSync.message}
            {cloudSync.lastSyncedAt > 0
              ? `${cloudSync.message ? " · " : ""}上次同步：${new Date(cloudSync.lastSyncedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
              : ""}
          </p>
        ) : null}
        <details className="cloud-setup">
          <summary>首次使用：Cloudflare Pages 3 步绑定 KV</summary>
          <ol>
            <li>打开 Cloudflare 控制台 → <strong>Storage &amp; Databases → KV</strong>，新建命名空间（例如 <code>shuati-sync</code>）。</li>
            <li>进入你的 Pages 项目 → <strong>Settings → Bindings</strong>，点击 Add → 选择 <strong>KV namespace</strong>，Variable name 填 <code>SHUATI_SYNC_KV</code>，绑定刚刚创建的命名空间。</li>
            <li>重新触发一次部署（或在 Deployments 中 Retry deployment），回到这里填口令即可自动同步。</li>
          </ol>
        </details>
      </section>

      <section className="panel sync-panel">
        <h2>离线备份与手动同步码</h2>
        <p className="deck tight">
          微信内置浏览器与手机 Safari / Chrome 本地存储彼此隔离。点「复制同步码」后切到另一个浏览器粘贴，3 秒就能同步全部题库、错题与收藏。
        </p>
        <div className="page-actions">
          <button type="button" className="btn btn-small" onClick={() => void handleCopySyncCode()}>
            复制同步码
          </button>
          <button
            type="button"
            className="btn-ghost btn-small"
            onClick={() => downloadText(`刷题图鉴备份-${new Date().toISOString().slice(0, 10)}.json`, serializeBackup(state), "application/json")}
          >
            导出 JSON 文件
          </button>
          {activeBank && activeMistakeCount > 0 ? (
            <button
              type="button"
              className="btn-ghost btn-small"
              onClick={() =>
                downloadText(
                  `${activeBank.name}-错题本-${new Date().toISOString().slice(0, 10)}.md`,
                  buildMistakesMarkdown(activeBank, state.progress),
                  "text/markdown;charset=utf-8",
                )
              }
            >
              导出错题本 (.md)
            </button>
          ) : null}
        </div>
        <div className="sync-row">
          <input
            value={syncInput}
            onChange={(event) => setSyncInput(event.target.value)}
            placeholder="在此粘贴 SHUATI-SYNC-... 同步码"
            aria-label="粘贴同步码"
          />
          <button type="button" className="btn-ghost btn-small" onClick={() => void handleParseSyncInput()}>
            识别同步码
          </button>
        </div>
        {syncNotice ? <p className="diff-note">{syncNotice}</p> : null}
      </section>

      {backupPayload ? (
        <section className="panel">
          <h2>确认导入备份 / 同步数据</h2>
          <p className="deck tight">合并模式会保留现有题库并叠加新进度；覆盖模式会完全替换为导入的数据。</p>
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
            <button
              type="button"
              className="text-button subtle-action"
              onClick={() => {
                setBackupPayload(null);
                setFileWarnings([]);
              }}
            >
              取消
            </button>
          </div>
        </section>
      ) : null}

      <section className="panel">
        <h2>导入题库格式</h2>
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
        <details>
          <summary>查看格式说明与可粘贴示例</summary>
          <div className="guide-grid">
            <div>
              <h3>JSON</h3>
              <p>顶层可以是题目数组，或 <code>{`{ "name", "questions" }`}</code>。题型用 single / multiple / blank，或中文「单选 / 多选 / 填空」。</p>
            </div>
            <div>
              <h3>CSV / TSV</h3>
              <p>表头认「题型、题干、选项、答案、解析、章节、考点」。选项用 | 分开，支持 UTF-8 BOM。</p>
            </div>
            <div>
              <h3>纯文本</h3>
              <p>题号支持 1. 、1、和（1）；选项支持 A. / A、；答案写「答案：B」或「答案：A,C」。</p>
            </div>
          </div>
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
        <p>把 .json、.csv、.tsv、.txt 或 .md 拖到这里</p>
        <label className="btn-ghost btn-small">
          选择文件
          <input
            type="file"
            accept=".json,.csv,.tsv,.txt,.md,text/plain,application/json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) readFile(file);
            }}
          />
        </label>
      </div>

      <label className="field">
        <span>或直接粘贴题目 / JSON / 同步码</span>
        <textarea value={raw} onChange={(event) => setRaw(event.target.value)} rows={6} placeholder="把题目、JSON 或同步码粘在这里" />
      </label>
      <button type="button" className="btn" onClick={() => void applyText(raw, hint)}>
        解析并预览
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

      {drafts ? (
        <section className="preview">
          <div className="result-head">
            <strong>
              {formatLabel} · 识别 {drafts.length} 题
            </strong>
            <span className="num">
              单选 {counts.single} · 多选 {counts.multiple} · 填空 {counts.blank} · 将导入 {counts.included}
            </span>
          </div>
          <div className="page-actions">
            <button type="button" className="btn-ghost btn-small" onClick={() => setDrafts(drafts.map((draft) => ({ ...draft, include: draft.warnings.length === 0 })))}>
              只保留没有警告的题
            </button>
            <button type="button" className="btn-ghost btn-small" onClick={() => setDrafts(drafts.map((draft) => revalidateDraft({ ...draft, include: true })))}>
              全部勾选
            </button>
          </div>
          <ol className="preview-list">
            {drafts.map((draft, index) => (
              <li key={draft.key} className="preview-card">
                <div className="preview-top">
                  <label>
                    <input
                      type="checkbox"
                      checked={draft.include}
                      onChange={(event) => updateDraft(draft.key, (item) => ({ ...item, include: event.target.checked }))}
                    />
                    导入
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
              <button type="button" aria-pressed={bankMode === "new"} onClick={() => setBankMode("new")}>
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
              确认导入 {counts.included} 题
            </button>
          </div>
        </section>
      ) : null}
    </>
  );
}
