"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatPercent, letterOf, searchHaystack, TYPE_LABEL } from "@/lib/format";
import { bankStats, masteryStatus } from "@/lib/stats";
import type { MasteryStatus, Question, QuestionProgress, QuestionType } from "@/lib/types";
import { progressKey } from "@/lib/types";
import { useAtlas } from "./AtlasProvider";
import { QuestionEditor } from "./QuestionEditor";
import { StatusMark } from "./StatusMark";

type StatusFilter = "all" | "new" | "wrong" | "due" | "mastered";

export function HomeCatalog() {
  const { ready, state, activeBank, now, storageError, actions } = useAtlas();
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<QuestionType | "all">("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [chapter, setChapter] = useState("");
  const [tag, setTag] = useState("");
  const [editor, setEditor] = useState<Question | null | "new" | null>(null);
  const [newBank, setNewBank] = useState("");
  const [rename, setRename] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmBank, setConfirmBank] = useState(false);

  const stats = activeBank && state ? bankStats(activeBank, state.progress, now) : null;
  const chapters = useMemo(() => {
    if (!activeBank) return [];
    return [...new Set(activeBank.questions.map((question) => question.chapter).filter(Boolean))];
  }, [activeBank]);
  const tags = useMemo(() => {
    if (!activeBank) return [];
    return [...new Set(activeBank.questions.flatMap((question) => question.tags))];
  }, [activeBank]);

  const rows = useMemo(() => {
    if (!activeBank || !state) return [];
    const needle = searchHaystack([query]);
    return activeBank.questions
      .map((question, index) => ({ question, index }))
      .filter(({ question }) => {
        if (typeFilter !== "all" && question.type !== typeFilter) return false;
        const status = masteryStatus(state.progress[progressKey(activeBank.id, question.id)], now);
        if (statusFilter === "new" && status !== "new") return false;
        if (statusFilter === "wrong" && status !== "wrong" && status !== "due") return false;
        if (statusFilter === "due" && status !== "due") return false;
        if (statusFilter === "mastered" && status !== "mastered") return false;
        if (chapter && question.chapter !== chapter) return false;
        if (tag && !question.tags.includes(tag)) return false;
        if (!needle) return true;
        const hay = searchHaystack([
          question.stem,
          question.explanation,
          question.chapter,
          ...question.tags,
          ...question.options,
          ...question.answer,
          ...(question.accepts?.flat() ?? []),
        ]);
        return hay.includes(needle);
      });
  }, [activeBank, state, query, typeFilter, statusFilter, chapter, tag, now]);

  if (!ready || !state || !activeBank || !stats) {
    return (
      <div className="loading-copy">
        <p className="kicker">目录</p>
        <h1>刷题图鉴</h1>
        <p className="deck">正在摊开这一册题库。</p>
      </div>
    );
  }

  const counts = countStatuses(activeBank.questions, activeBank.id, state.progress, now);
  const editing = editor === "new" ? null : editor;

  return (
    <>
      <header className="page-head">
        <p className="kicker">题库目录</p>
        <h1>刷题图鉴</h1>
        <p className="deck">
          把选择题和填空题收成一册可以检索的图鉴。错一次就记入勘误，到期再推回来；同义答案、全角半角和多写的字，都会摊开对照。
        </p>
      </header>
      {storageError ? <p className="callout">{storageError}</p> : null}

      <section className="bank-grid" aria-label="题库">
        {state.banks.map((bank) => {
          const bankFigures = bankStats(bank, state.progress, now);
          const active = bank.id === activeBank.id;
          return (
            <button
              key={bank.id}
              type="button"
              className={active ? "bank-card is-active" : "bank-card"}
              aria-pressed={active}
              onClick={() => actions.setActiveBank(bank.id)}
            >
              {bank.sample ? <span className="sample-flag">示例题库</span> : <span className="sample-flag quiet">自建</span>}
              <strong>{bank.name}</strong>
              <span className="bank-figures num">
                {bankFigures.total} 题 · 已练 {bankFigures.practiced} · 正确率 {formatPercent(bankFigures.accuracy)} · 错题{" "}
                {bankFigures.activeMistakes} · 待复习 {bankFigures.due}
              </span>
            </button>
          );
        })}
      </section>

      <details className="panel bank-admin">
        <summary>管理题库</summary>
        <div className="admin-grid">
          <form
            className="inline-add"
            onSubmit={(event) => {
              event.preventDefault();
              actions.createBank(newBank);
              setNewBank("");
            }}
          >
            <label>
              <span>新题库</span>
              <input value={newBank} onChange={(event) => setNewBank(event.target.value)} placeholder="例如：内科基础" />
            </label>
            <button type="submit" className="btn-small btn">
              建立
            </button>
          </form>
          <form
            className="inline-add"
            onSubmit={(event) => {
              event.preventDefault();
              actions.renameBank(activeBank.id, rename || activeBank.name);
              setRename("");
            }}
          >
            <label>
              <span>重命名当前题库</span>
              <input value={rename} onChange={(event) => setRename(event.target.value)} placeholder={activeBank.name} />
            </label>
            <button type="submit" className="btn-ghost btn-small">
              改名
            </button>
          </form>
          <div className="admin-actions">
            <button type="button" className="btn-ghost btn-small" onClick={() => actions.restoreSamples()}>
              恢复缺失的示例题库
            </button>
            {activeBank.sample ? (
              <button type="button" className="btn-ghost btn-small" onClick={() => actions.resetSample(activeBank.id)}>
                把示例题恢复成初始内容
              </button>
            ) : null}
            {confirmBank ? (
              <>
                <span>删除「{activeBank.name}」和它的进度？</span>
                <button type="button" className="btn-small btn-danger" onClick={() => { actions.deleteBank(activeBank.id); setConfirmBank(false); }}>
                  确认删除
                </button>
                <button type="button" className="btn-ghost btn-small" onClick={() => setConfirmBank(false)}>
                  取消
                </button>
              </>
            ) : (
              <button type="button" className="btn-small btn-danger" onClick={() => setConfirmBank(true)}>
                删除当前题库
              </button>
            )}
          </div>
        </div>
      </details>

      <section className="stat-grid" aria-label="当前题库">
        <Stat label="总题" value={String(stats.total)} />
        <Stat label="已练" value={String(stats.practiced)} />
        <Stat label="正确率" value={formatPercent(stats.accuracy)} tone={stats.accuracy !== null && stats.accuracy >= 0.8 ? "ok" : undefined} />
        <Stat label="活跃错题" value={String(stats.activeMistakes)} tone={stats.activeMistakes > 0 ? "bad" : undefined} />
        <Stat label="待复习" value={String(stats.due)} tone={stats.due > 0 ? "due" : undefined} />
      </section>

      <div className="page-actions">
        <Link className="btn" href="/practice?mode=sequential&autostart=1">
          顺序刷题
        </Link>
        <Link className="btn-ghost" href="/practice?mode=random&autostart=1">
          随机刷题
        </Link>
        <Link className="btn-ghost" href="/practice?mode=drill&autostart=1">
          今日纠错卷
        </Link>
        <Link className="btn-ghost" href="/practice?mode=mistakes&autostart=1">
          错题重刷
        </Link>
        <button type="button" className="btn-ghost" onClick={() => setEditor("new")}>
          手工加一题
        </button>
        <Link className="text-link" href="/import">
          导入或备份
        </Link>
      </div>

      <div className="search">
        <div className="search-field">
          <label htmlFor="catalog-search">检索题干、答案、解析、章节或考点</label>
          <input
            id="catalog-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="例如：灵敏度、鸦片战争、约登"
          />
        </div>
        {query ? (
          <button type="button" className="btn-ghost" onClick={() => setQuery("")}>
            清空
          </button>
        ) : null}
      </div>

      <div className="facets">
        <FilterRow label="题型">
          <FilterChip pressed={typeFilter === "all"} onClick={() => setTypeFilter("all")}>
            全部
          </FilterChip>
          {(["single", "multiple", "blank"] as const).map((type) => (
            <FilterChip key={type} pressed={typeFilter === type} onClick={() => setTypeFilter(type)}>
              {TYPE_LABEL[type]}
            </FilterChip>
          ))}
        </FilterRow>
        <FilterRow label="状态">
          <FilterChip pressed={statusFilter === "all"} onClick={() => setStatusFilter("all")}>
            全部
          </FilterChip>
          <FilterChip pressed={statusFilter === "new"} onClick={() => setStatusFilter("new")}>
            未刷 <span className="chip-count">{counts.new}</span>
          </FilterChip>
          <FilterChip pressed={statusFilter === "wrong"} onClick={() => setStatusFilter("wrong")}>
            错题 <span className="chip-count">{counts.wrong}</span>
          </FilterChip>
          <FilterChip pressed={statusFilter === "due"} onClick={() => setStatusFilter("due")}>
            待复习 <span className="chip-count">{counts.due}</span>
          </FilterChip>
          <FilterChip pressed={statusFilter === "mastered"} onClick={() => setStatusFilter("mastered")}>
            已掌握 <span className="chip-count">{counts.mastered}</span>
          </FilterChip>
        </FilterRow>
        {chapters.length > 0 ? (
          <FilterRow label="章节">
            <FilterChip pressed={chapter === ""} onClick={() => setChapter("")}>
              全部
            </FilterChip>
            {chapters.map((item) => (
              <FilterChip key={item} pressed={chapter === item} onClick={() => setChapter(item)}>
                {item}
              </FilterChip>
            ))}
          </FilterRow>
        ) : null}
        {tags.length > 0 ? (
          <FilterRow label="考点">
            <FilterChip pressed={tag === ""} onClick={() => setTag("")}>
              全部
            </FilterChip>
            {tags.map((item) => (
              <FilterChip key={item} pressed={tag === item} onClick={() => setTag(item)}>
                {item}
              </FilterChip>
            ))}
          </FilterRow>
        ) : null}
      </div>

      <div className="result-head">
        <strong>{activeBank.name}</strong>
        <span>
          显示 {rows.length} / {activeBank.questions.length}
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="empty">{activeBank.questions.length === 0 ? "这册还没有题。可以手工加一题，或从导入页贴进来。" : "没有对上的题目。清空检索或筛选再看。"}</p>
      ) : (
        <ol className="ledger">
          {rows.map(({ question, index }) => {
            const status = masteryStatus(state.progress[progressKey(activeBank.id, question.id)], now);
            return (
              <li key={question.id} className="q-row">
                <span className="q-no num">{String(index + 1).padStart(2, "0")}</span>
                <div className="q-copy">
                  <span className="q-stem">{question.stem}</span>
                  <span className="q-meta">
                    <span className="type-pill">{TYPE_LABEL[question.type]}</span>
                    {question.chapter ? <span>{question.chapter}</span> : null}
                    {question.tags.map((item) => (
                      <span key={item}>#{item}</span>
                    ))}
                    <StatusMark status={status} />
                  </span>
                </div>
                <div className="q-actions">
                  <Link href={`/practice?mode=single&qid=${question.id}&autostart=1`}>练</Link>
                  <button type="button" onClick={() => setEditor(question)}>
                    编辑
                  </button>
                  {confirmDelete === question.id ? (
                    <button
                      type="button"
                      className="danger-text"
                      onClick={() => {
                        actions.deleteQuestion(activeBank.id, question.id);
                        setConfirmDelete(null);
                      }}
                    >
                      确认删除
                    </button>
                  ) : (
                    <button type="button" onClick={() => setConfirmDelete(question.id)}>
                      删除
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {activeBank.questions.some((question) => question.type !== "blank" && question.options.length > 0) ? (
        <p className="footnote">选项在刷题时按 {letterOf(0)}–{letterOf(3)} 展开。目录只列题干，避免先看见答案。</p>
      ) : null}

      {editor !== null ? (
        <QuestionEditor
          initial={editing}
          onClose={() => setEditor(null)}
          onSave={(question) => {
            actions.saveQuestion(activeBank.id, question);
            setEditor(null);
          }}
        />
      ) : null}
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "ok" | "bad" | "due" }) {
  return (
    <div className={tone ? `stat tone-${tone}` : "stat"}>
      <span>{label}</span>
      <b className="num">{value}</b>
    </div>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="facet">
      <span className="facet-name">{label}</span>
      <div className="facet-options">{children}</div>
    </div>
  );
}

function FilterChip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="chip" aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}

function countStatuses(questions: Question[], bankId: string, progress: Record<string, QuestionProgress>, now: number) {
  const counts: Record<MasteryStatus, number> = { new: 0, practicing: 0, wrong: 0, due: 0, mastered: 0 };
  for (const question of questions) {
    const status = masteryStatus(progress[progressKey(bankId, question.id)], now);
    counts[status] += 1;
    if (status === "due") counts.wrong += 1;
  }
  return counts;
}
