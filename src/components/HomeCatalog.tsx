"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatPercent, letterOf, searchHaystack, TYPE_LABEL } from "@/lib/format";
import { loadSavedSession, type SavedSessionEntry } from "@/lib/sessionStore";
import { bankStats, masteryStatus } from "@/lib/stats";
import type { MasteryStatus, Question, QuestionProgress, QuestionType } from "@/lib/types";
import { progressKey } from "@/lib/types";
import { useAtlas } from "./AtlasProvider";
import { QuestionEditor } from "./QuestionEditor";
import { StatusMark } from "./StatusMark";

type StatusFilter = "all" | "new" | "starred" | "wrong" | "due" | "mastered";

export function HomeCatalog() {
  const { ready, state, activeBank, now, storageError, actions } = useAtlas();
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<QuestionType | "all">("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [chapter, setChapter] = useState("");
  const [tag, setTag] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [savedEntry, setSavedEntry] = useState<SavedSessionEntry | null>(null);
  const [editor, setEditor] = useState<Question | null | "new" | null>(null);
  const [newBank, setNewBank] = useState("");
  const [rename, setRename] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmBank, setConfirmBank] = useState(false);

  const stats = activeBank && state ? bankStats(activeBank, state.progress, now) : null;
  const validIds = useMemo(() => new Set((activeBank?.questions ?? []).map((question) => question.id)), [activeBank]);

  useEffect(() => {
    if (!ready || !activeBank) {
      setSavedEntry(null);
      return;
    }
    setSavedEntry(loadSavedSession(activeBank.id, validIds));
  }, [ready, activeBank, validIds]);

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
        const record = state.progress[progressKey(activeBank.id, question.id)];
        const status = masteryStatus(record, now);
        if (statusFilter === "new" && status !== "new") return false;
        if (statusFilter === "starred" && !record?.starred) return false;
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

  if (!ready || !state) {
    return (
      <div className="loading-copy">
        <h1>刷题图鉴</h1>
        <p className="deck">正在加载题库…</p>
      </div>
    );
  }

  if (!activeBank || !stats) {
    return (
      <>
        <header className="focus-hero">
          <div className="focus-hero-copy">
            <h1>刷题图鉴</h1>
            <p className="deck">还没有题目。导入你自己的题库之后，就可以检索、刷题，并把错题留下来复习。</p>
          </div>
          <div className="focus-actions">
            <Link className="btn" href="/import">
              导入题库
            </Link>
          </div>
        </header>
        <form
          className="panel inline-add"
          onSubmit={(event) => {
            event.preventDefault();
            actions.createBank(newBank);
            setNewBank("");
          }}
        >
          <label>
            <span>或先建一个空题库，再逐题添加</span>
            <input value={newBank} onChange={(event) => setNewBank(event.target.value)} placeholder="例如：内科基础" />
          </label>
          <button type="submit" className="btn">
            建立
          </button>
        </form>
      </>
    );
  }

  const counts = countStatuses(activeBank.questions, activeBank.id, state.progress, now);
  const editing = editor === "new" ? null : editor;
  const activeFilterCount =
    (typeFilter !== "all" ? 1 : 0) +
    (statusFilter !== "all" ? 1 : 0) +
    (chapter ? 1 : 0) +
    (tag ? 1 : 0);

  function clearFilters() {
    setTypeFilter("all");
    setStatusFilter("all");
    setChapter("");
    setTag("");
  }

  return (
    <>
      {storageError ? <p className="callout">{storageError}</p> : null}

      <div className="bank-bar" role="region" aria-label="题库切换">
        <div className="bank-tabs">
          {state.banks.map((bank) => {
            const active = bank.id === activeBank.id;
            return (
              <button
                key={bank.id}
                type="button"
                className={active ? "bank-tab is-active" : "bank-tab"}
                aria-pressed={active}
                onClick={() => {
                  actions.setActiveBank(bank.id);
                  setConfirmBank(false);
                }}
              >
                <span>{bank.name}</span>
                <small className="num">{bank.questions.length}</small>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="text-button subtle-action"
          aria-expanded={showAdmin}
          onClick={() => setShowAdmin((value) => !value)}
        >
          {showAdmin ? "收起管理" : "管理题库"}
        </button>
      </div>

      {showAdmin ? (
        <section className="panel bank-admin" aria-label="管理题库">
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
                <span>新建题库</span>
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
              {confirmBank ? (
                <>
                  <span className="confirm-copy">删除「{activeBank.name}」？</span>
                  <button
                    type="button"
                    className="btn-small btn-danger"
                    onClick={() => {
                      actions.deleteBank(activeBank.id);
                      setConfirmBank(false);
                    }}
                  >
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
        </section>
      ) : null}

      <header className="focus-hero">
        <div className="focus-hero-copy">
          <h1>{activeBank.name}</h1>
          <p className="inline-metrics num">
            <span>{stats.total} 题</span>
            <span>未刷 {counts.new}</span>
            <span>已练 {stats.practiced}</span>
            <span>正确率 {formatPercent(stats.accuracy)}</span>
            {stats.activeMistakes > 0 ? <span className="metric-bad">错题 {stats.activeMistakes}</span> : <span>错题 0</span>}
            {stats.due > 0 ? <span className="metric-due">待复习 {stats.due}</span> : <span>待复习 0</span>}
            {counts.starred > 0 ? <span className="metric-star">收藏 {counts.starred}</span> : null}
          </p>
        </div>

        <div className="focus-actions">
          {savedEntry ? (
            <Link className="btn" href="/practice?resume=1">
              继续上次 ({savedEntry.session.index + 1}/{savedEntry.session.ids.length})
            </Link>
          ) : null}
          {counts.new > 0 ? (
            <Link className={savedEntry ? "btn-ghost" : "btn"} href="/practice?mode=unseen&autostart=1">
              只刷未刷 ({counts.new})
            </Link>
          ) : null}
          <Link className={savedEntry || counts.new > 0 ? "btn-ghost" : "btn"} href="/practice?mode=sequential&autostart=1">
            顺序刷题
          </Link>
          <Link className="btn-ghost" href="/practice?mode=random&autostart=1">
            随机刷题
          </Link>
          {counts.starred > 0 ? (
            <Link className="btn-ghost" href="/practice?mode=starred&autostart=1">
              只刷收藏 ({counts.starred})
            </Link>
          ) : null}
          <Link className="btn-ghost" href="/practice?mode=drill&autostart=1">
            今日纠错卷
          </Link>
          {stats.activeMistakes > 0 ? (
            <Link className="btn-ghost" href="/practice?mode=mistakes&autostart=1">
              错题重刷
            </Link>
          ) : null}
          <button type="button" className="btn-ghost" onClick={() => setEditor("new")}>
            + 加一题
          </button>
        </div>
      </header>

      <div className="toolbar">
        <div className="search-box">
          <svg className="search-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            id="catalog-search"
            aria-label="检索题干、答案、解析、章节或考点"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索题干、考点或章节…"
          />
          {query ? (
            <button type="button" className="icon-clear" onClick={() => setQuery("")} aria-label="清空搜索">
              清空
            </button>
          ) : null}
        </div>

        <button
          type="button"
          className={showFilters || activeFilterCount > 0 ? "btn-ghost btn-small is-toggled" : "btn-ghost btn-small"}
          aria-expanded={showFilters}
          onClick={() => setShowFilters((value) => !value)}
        >
          筛选{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
        </button>

        {activeFilterCount > 0 ? (
          <button type="button" className="text-button subtle-action" onClick={clearFilters}>
            重置
          </button>
        ) : null}

        <span className="toolbar-count num">
          {rows.length} / {activeBank.questions.length}
        </span>
      </div>

      {showFilters ? (
        <div className="facets panel">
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
            <FilterChip pressed={statusFilter === "starred"} onClick={() => setStatusFilter("starred")}>
              已收藏 <span className="chip-count">{counts.starred}</span>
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
      ) : null}

      {rows.length === 0 ? (
        <p className="empty">
          {activeBank.questions.length === 0 ? "当前题库还是空的，可以点击「+ 加一题」或前往导入页添加。" : "没有匹配的题目，试试清空搜索或重置筛选。"}
        </p>
      ) : (
        <ol className="ledger">
          {rows.map(({ question, index }) => {
            const record = state.progress[progressKey(activeBank.id, question.id)];
            const status = masteryStatus(record, now);
            const starred = Boolean(record?.starred);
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
                <div className={starred ? "q-actions has-star" : "q-actions"}>
                  <button
                    type="button"
                    className={starred ? "star-btn is-starred" : "star-btn"}
                    aria-pressed={starred}
                    aria-label={starred ? "取消收藏" : "标星收藏"}
                    onClick={() => actions.toggleStar(activeBank.id, question.id)}
                  >
                    <svg viewBox="0 0 24 24" width="15" height="15" fill={starred ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polygon points="12 2.8 14.9 8.7 21.4 9.6 16.7 14.2 17.8 20.6 12 17.5 6.2 20.6 7.3 14.2 2.6 9.6 9.1 8.7 12 2.8" />
                    </svg>
                  </button>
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
                      确认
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
        <p className="footnote">选项在刷题时按 {letterOf(0)}–{letterOf(3)} 展开，目录页隐藏选项以防剧透。</p>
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
  const counts: Record<MasteryStatus, number> & { starred: number } = {
    new: 0,
    practicing: 0,
    wrong: 0,
    due: 0,
    mastered: 0,
    starred: 0,
  };
  for (const question of questions) {
    const record = progress[progressKey(bankId, question.id)];
    const status = masteryStatus(record, now);
    counts[status] += 1;
    if (status === "due") counts.wrong += 1;
    if (record?.starred) counts.starred += 1;
  }
  return counts;
}
