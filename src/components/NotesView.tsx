"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { downloadText } from "@/lib/format";
import {
  hasClozeBlanks,
  KNOWLEDGE_JSON_TEMPLATE,
  KNOWLEDGE_MD_TEMPLATE,
  parseKnowledgeImport,
  splitClozeSegments,
  type ParsedKnowledgeResult,
} from "@/lib/knowledgeParse";
import {
  KNOWLEDGE_LADDER_DAYS,
  knowledgeKey,
  uid,
  type KnowledgeDeck,
  type KnowledgeGrade,
  type KnowledgePoint,
  type KnowledgeProgress,
} from "@/lib/types";
import { useAtlas } from "./AtlasProvider";

type NotesTab = "study" | "browse" | "import";
type StudyMode = "due" | "unseen" | "random" | "starred" | "all";
type CardStyle = "flashcard" | "cloze";
type BrowseFilter = "all" | "new" | "due" | "mastered" | "starred";

interface StudySession {
  mode: StudyMode;
  queue: string[];
  cursor: number;
  doneCount: number;
  grades: Record<KnowledgeGrade, number>;
}

function shuffleIds(list: string[]): string[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

function isMastered(rec: KnowledgeProgress | undefined): boolean {
  return Boolean(rec && rec.streak >= 2 && rec.level >= 2);
}

function isDue(rec: KnowledgeProgress | undefined, now: number): boolean {
  return Boolean(rec && rec.nextReviewAt !== undefined && rec.nextReviewAt <= now);
}

function buildDeckMarkdown(deck: KnowledgeDeck): string {
  const lines: string[] = [`# ${deck.name}`, ""];
  let lastChapter = "";
  for (const item of deck.items) {
    if (item.chapter && item.chapter !== lastChapter) {
      lines.push(`# ${item.chapter}`, "");
      lastChapter = item.chapter;
    }
    lines.push(`## ${item.title}`);
    lines.push(item.content);
    if (item.tip) lines.push(`口诀：${item.tip}`);
    if (item.tags.length > 0) lines.push(`标签：${item.tags.join(", ")}`);
    lines.push("");
  }
  return lines.join("\n");
}

function renderClozeText(
  content: string,
  revealedAll: boolean,
  revealedSet: Set<number>,
  onRevealBlank: (index: number) => void,
) {
  const segments = splitClozeSegments(content);
  return segments.map((seg, i) => {
    if (seg.kind === "text") {
      return <span key={`t-${i}`}>{seg.text}</span>;
    }
    const open = revealedAll || revealedSet.has(seg.index);
    return (
      <button
        key={`b-${seg.index}`}
        type="button"
        className={`cloze-chip ${open ? "is-open" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          onRevealBlank(seg.index);
        }}
      >
        {open ? seg.text : "点击显示"}
      </button>
    );
  });
}

export function NotesView() {
  const { ready, state, activeKnowledgeDeck, now, actions } = useAtlas();

  const [tab, setTab] = useState<NotesTab>("study");
  const [cardStyle, setCardStyle] = useState<CardStyle>("flashcard");
  const [studyChapter, setStudyChapter] = useState("");
  const [session, setSession] = useState<StudySession | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [revealedBlanks, setRevealedBlanks] = useState<Set<number>>(new Set());
  const [sessionSummary, setSessionSummary] = useState<{
    doneCount: number;
    grades: Record<KnowledgeGrade, number>;
  } | null>(null);

  // Browse state
  const [query, setQuery] = useState("");
  const [browseFilter, setBrowseFilter] = useState<BrowseFilter>("all");
  const [browseChapter, setBrowseChapter] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Deck admin state
  const [newDeckName, setNewDeckName] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [showDeckAdmin, setShowDeckAdmin] = useState(false);

  // Item editor modal
  const [editingItem, setEditingItem] = useState<KnowledgePoint | null>(null);
  const [editorTitle, setEditorTitle] = useState("");
  const [editorContent, setEditorContent] = useState("");
  const [editorChapter, setEditorChapter] = useState("");
  const [editorTags, setEditorTags] = useState("");
  const [editorTip, setEditorTip] = useState("");

  // Import state
  const [importRaw, setImportRaw] = useState("");
  const [importResult, setImportResult] = useState<ParsedKnowledgeResult | null>(null);
  const [importMode, setImportMode] = useState<"append" | "new">("new");
  const [importDeckName, setImportDeckName] = useState("");
  const [importMessage, setImportMessage] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const deck = activeKnowledgeDeck;
  const items = deck?.items ?? [];

  const chapters = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.chapter) set.add(item.chapter);
    }
    return [...set];
  }, [items]);

  const stats = useMemo(() => {
    if (!deck || !state) {
      return { total: 0, due: 0, unseen: 0, mastered: 0, starred: 0 };
    }
    let due = 0;
    let unseen = 0;
    let mastered = 0;
    let starred = 0;
    for (const item of deck.items) {
      const rec = state.knowledgeProgress[knowledgeKey(deck.id, item.id)];
      if (!rec || rec.reviews === 0) unseen += 1;
      if (isDue(rec, now)) due += 1;
      if (isMastered(rec)) mastered += 1;
      if (rec?.starred) starred += 1;
    }
    return { total: deck.items.length, due, unseen, mastered, starred };
  }, [deck, state, now]);

  const currentItem = useMemo(() => {
    if (!session || !deck) return null;
    const id = session.queue[session.cursor];
    if (!id) return null;
    return deck.items.find((item) => item.id === id) ?? null;
  }, [session, deck]);

  const currentProgress = useMemo(() => {
    if (!currentItem || !deck || !state) return undefined;
    return state.knowledgeProgress[knowledgeKey(deck.id, currentItem.id)];
  }, [currentItem, deck, state]);

  const filteredBrowseItems = useMemo(() => {
    if (!deck || !state) return [];
    const q = query.trim().toLowerCase();
    return deck.items.filter((item) => {
      const rec = state.knowledgeProgress[knowledgeKey(deck.id, item.id)];
      if (browseChapter && item.chapter !== browseChapter) return false;
      if (browseFilter === "new" && rec && rec.reviews > 0) return false;
      if (browseFilter === "due" && !isDue(rec, now)) return false;
      if (browseFilter === "mastered" && !isMastered(rec)) return false;
      if (browseFilter === "starred" && !rec?.starred) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.chapter.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [deck, state, query, browseChapter, browseFilter, now]);

  // Keyboard shortcuts during study session
  useEffect(() => {
    if (!session || !currentItem || editingItem) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (event.key === " " || event.key === "Enter") {
        if (!revealed) {
          event.preventDefault();
          setRevealed(true);
        }
      } else if (revealed) {
        if (event.key === "1") {
          event.preventDefault();
          handleGrade("again");
        } else if (event.key === "2") {
          event.preventDefault();
          handleGrade("hard");
        } else if (event.key === "3") {
          event.preventDefault();
          handleGrade("good");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!ready || !state) {
    return (
      <div className="loading-copy">
        <p className="kicker">记忆</p>
        <h1>知识点背诵</h1>
        <p className="deck">正在加载资料库…</p>
      </div>
    );
  }

  function startSession(mode: StudyMode) {
    if (!deck || !state) return;
    const pool = deck.items.filter((item) => !studyChapter || item.chapter === studyChapter);
    let ids: string[] = [];

    if (mode === "due") {
      const dueIds = pool
        .filter((item) => isDue(state.knowledgeProgress[knowledgeKey(deck.id, item.id)], now))
        .map((item) => item.id);
      const learningIds = pool
        .filter((item) => {
          const rec = state.knowledgeProgress[knowledgeKey(deck.id, item.id)];
          return !dueIds.includes(item.id) && (!rec || !isMastered(rec));
        })
        .map((item) => item.id);
      ids = [...dueIds, ...learningIds].slice(0, 30);
    } else if (mode === "unseen") {
      ids = pool
        .filter((item) => {
          const rec = state.knowledgeProgress[knowledgeKey(deck.id, item.id)];
          return !rec || rec.reviews === 0;
        })
        .map((item) => item.id);
    } else if (mode === "starred") {
      ids = pool
        .filter((item) => Boolean(state.knowledgeProgress[knowledgeKey(deck.id, item.id)]?.starred))
        .map((item) => item.id);
    } else if (mode === "random") {
      ids = shuffleIds(pool.map((item) => item.id));
    } else {
      ids = pool.map((item) => item.id);
    }

    if (ids.length === 0) return;
    setSessionSummary(null);
    setRevealed(false);
    setRevealedBlanks(new Set());
    setSession({
      mode,
      queue: ids,
      cursor: 0,
      doneCount: 0,
      grades: { again: 0, hard: 0, good: 0 },
    });
  }

  function handleGrade(grade: KnowledgeGrade) {
    if (!session || !currentItem || !deck) return;
    actions.reviewKnowledgeItem(deck.id, currentItem.id, grade);

    const nextQueue = [...session.queue];
    if (grade === "again") {
      // Re-insert 3 cards ahead (or at end) so user recalls it again this session
      const insertAt = Math.min(nextQueue.length, session.cursor + 4);
      nextQueue.splice(insertAt, 0, currentItem.id);
    }

    const nextGrades = { ...session.grades, [grade]: session.grades[grade] + 1 };
    const nextCursor = session.cursor + 1;
    const nextDone = session.doneCount + 1;

    setRevealed(false);
    setRevealedBlanks(new Set());

    if (nextCursor >= nextQueue.length) {
      setSession(null);
      setSessionSummary({ doneCount: nextDone, grades: nextGrades });
    } else {
      setSession({
        ...session,
        queue: nextQueue,
        cursor: nextCursor,
        doneCount: nextDone,
        grades: nextGrades,
      });
    }
  }

  function goPreviousCard() {
    if (!session || session.cursor <= 0) return;
    setSession({ ...session, cursor: session.cursor - 1 });
    setRevealed(true);
    setRevealedBlanks(new Set());
  }

  function openNewItemModal() {
    setEditingItem({ id: uid("kp"), title: "", content: "", chapter: browseChapter, tags: [] });
    setEditorTitle("");
    setEditorContent("");
    setEditorChapter(browseChapter);
    setEditorTags("");
    setEditorTip("");
  }

  function openEditItemModal(item: KnowledgePoint) {
    setEditingItem(item);
    setEditorTitle(item.title);
    setEditorContent(item.content);
    setEditorChapter(item.chapter);
    setEditorTags(item.tags.join(", "));
    setEditorTip(item.tip ?? "");
  }

  function saveItemModal() {
    if (!deck || !editingItem) return;
    const title = editorTitle.trim();
    const content = editorContent.trim();
    if (!title && !content) return;
    const tags = editorTags
      .split(/[,，、;；\s]+/)
      .map((t) => t.replace(/^#/, "").trim())
      .filter(Boolean);
    actions.saveKnowledgeItem(deck.id, {
      id: editingItem.id,
      title: title || content.slice(0, 28),
      content: content || title,
      chapter: editorChapter.trim(),
      tags,
      tip: editorTip.trim() || undefined,
    });
    setEditingItem(null);
  }

  function handleParseImport(text: string) {
    setImportRaw(text);
    setImportMessage("");
    if (!text.trim()) {
      setImportResult(null);
      return;
    }
    const parsed = parseKnowledgeImport(text);
    setImportResult(parsed);
    if (parsed.deckName && !importDeckName) {
      setImportDeckName(parsed.deckName);
    }
  }

  function handleImportFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      const baseName = file.name.replace(/\.(md|txt|csv|tsv|json)$/i, "").trim();
      if (baseName && !importDeckName) setImportDeckName(baseName);
      handleParseImport(text);
    };
    reader.readAsText(file, "utf-8");
  }

  function commitKnowledgeImport() {
    if (!importResult || importResult.items.length === 0) {
      setImportMessage("没有识别到可导入的知识点。");
      return;
    }
    if (importMode === "append" && deck) {
      actions.importKnowledgeItems(deck.id, importResult.items);
      setImportMessage(`已追加 ${importResult.items.length} 条知识点到「${deck.name}」。`);
    } else {
      const name = importDeckName.trim() || importResult.deckName || `知识点资料 ${new Date().toISOString().slice(5, 10)}`;
      actions.importNewKnowledgeDeck(name, importResult.items);
      setImportMessage(`已新建资料库「${name}」，共导入 ${importResult.items.length} 条知识点。`);
    }
    setImportRaw("");
    setImportResult(null);
    setTab("study");
  }

  // Active Study Session View
  if (session && currentItem && deck) {
    const useCloze = cardStyle === "cloze" && hasClozeBlanks(currentItem.content);
    const pct = Math.round(((session.cursor + 1) / session.queue.length) * 100);
    const nextGoodDays =
      KNOWLEDGE_LADDER_DAYS[Math.min(currentProgress?.level ?? 0, KNOWLEDGE_LADDER_DAYS.length - 1)] ?? 30;

    return (
      <section
        className="session notes-session"
        onTouchStart={(e) => {
          const t = e.touches[0];
          if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          const t = e.changedTouches[0];
          if (!start || !t) return;
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (dx >= 64 && Math.abs(dx) >= Math.abs(dy) * 1.6 && session.cursor > 0) {
            goPreviousCard();
          }
        }}
      >
        <div className="session-top">
          <span className="session-meta">
            {deck.name} · {session.cursor + 1} / {session.queue.length}
          </span>
          <div className="session-top-actions">
            {session.cursor > 0 ? (
              <button type="button" className="text-button subtle-action" onClick={goPreviousCard}>
                上一条
              </button>
            ) : null}
            <button
              type="button"
              className={`star-btn ${currentProgress?.starred ? "is-starred" : ""}`}
              aria-label={currentProgress?.starred ? "取消收藏" : "收藏知识点"}
              onClick={() => actions.toggleKnowledgeStar(deck.id, currentItem.id)}
            >
              {currentProgress?.starred ? "★" : "☆"}
            </button>
            <button
              type="button"
              className="text-button subtle-action"
              onClick={() => {
                setSession(null);
                setRevealed(false);
              }}
            >
              结束本轮
            </button>
          </div>
        </div>

        <div className="session-progress" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </div>

        <div
          className={`note-card ${revealed ? "is-revealed" : ""}`}
          onClick={() => {
            if (!revealed) setRevealed(true);
          }}
        >
          <div className="note-card-meta">
            {currentItem.chapter ? <span className="tag">{currentItem.chapter}</span> : null}
            {currentItem.tags.map((tag) => (
              <span key={tag} className="tag">
                #{tag}
              </span>
            ))}
            {useCloze ? <span className="tag">挖空模式</span> : null}
          </div>

          <h2 className="note-card-title">{currentItem.title}</h2>

          {useCloze ? (
            <div className="note-card-body">
              {renderClozeText(currentItem.content, revealed, revealedBlanks, (idx) => {
                setRevealedBlanks((prev) => {
                  const next = new Set(prev);
                  next.add(idx);
                  return next;
                });
              })}
            </div>
          ) : revealed ? (
            <div className="note-card-body">
              {renderClozeText(currentItem.content, true, revealedBlanks, () => {})}
            </div>
          ) : (
            <p className="note-card-prompt">先在脑中回想核心要点，点击卡片或下方按钮查看答案</p>
          )}

          {revealed && currentItem.tip ? (
            <div className="note-tip">
              <strong>口诀 / 提示：</strong>
              {currentItem.tip}
            </div>
          ) : null}
        </div>

        {revealed ? (
          <details className="note-box" onClick={(e) => e.stopPropagation()}>
            <summary>个人助记笔记{currentProgress?.note ? "（已记录）" : ""}</summary>
            <textarea
              rows={2}
              value={currentProgress?.note ?? ""}
              onChange={(e) => actions.updateKnowledgeNote(deck.id, currentItem.id, e.target.value)}
              placeholder="写下自己的联想、易混点或口诀…"
            />
          </details>
        ) : null}

        <div className="desktop-action-row page-actions">
          {!revealed ? (
            <button type="button" className="btn" onClick={() => setRevealed(true)}>
              显示答案 <span className="key-hint">Space</span>
            </button>
          ) : (
            <div className="grade-row">
              <button type="button" className="btn-danger" onClick={() => handleGrade("again")}>
                忘了 · 本轮重来 <span className="key-hint">1</span>
              </button>
              <button type="button" className="btn-ghost" onClick={() => handleGrade("hard")}>
                模糊 · 1天后 <span className="key-hint">2</span>
              </button>
              <button type="button" className="btn" onClick={() => handleGrade("good")}>
                记住了 · {nextGoodDays}天后 <span className="key-hint">3</span>
              </button>
            </div>
          )}
        </div>

        <div className="session-dock" role="region" aria-label="背诵操作栏">
          {!revealed ? (
            <>
              <span className="dock-status">
                第 {session.cursor + 1} / {session.queue.length} 条
              </span>
              <div className="dock-btns">
                <button type="button" className="btn" onClick={() => setRevealed(true)}>
                  显示答案
                </button>
              </div>
            </>
          ) : (
            <div className="dock-grades">
              <button type="button" className="btn-danger btn-small" onClick={() => handleGrade("again")}>
                忘了
              </button>
              <button type="button" className="btn-ghost btn-small" onClick={() => handleGrade("hard")}>
                模糊 · 1天
              </button>
              <button type="button" className="btn btn-small" onClick={() => handleGrade("good")}>
                记住了 · {nextGoodDays}天
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  return (
    <>
      <header className="page-head">
        <p className="kicker">主动回忆 · 间隔重复</p>
        <h1>知识点背诵</h1>
        <p className="deck">导入你自己的笔记、提纲或 Markdown 资料，用闪卡与挖空模式高效背诵。</p>
      </header>

      <section className="panel notes-bar">
        <div className="bank-bar-row">
          <div className="bank-select-wrap">
            <label htmlFor="kdeck-select" className="sr-only">
              当前资料库
            </label>
            {state.knowledgeDecks.length > 0 ? (
              <select
                id="kdeck-select"
                value={deck?.id ?? ""}
                onChange={(e) => {
                  actions.setActiveKnowledgeDeck(e.target.value);
                  setStudyChapter("");
                  setBrowseChapter("");
                }}
              >
                {state.knowledgeDecks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}（{d.items.length} 条）
                  </option>
                ))}
              </select>
            ) : (
              <span className="muted">还没有知识点资料库</span>
            )}
          </div>
          <div className="seg" role="tablist" aria-label="背诵功能切换">
            {(
              [
                ["study", "开始背诵"],
                ["browse", `知识目录 (${items.length})`],
                ["import", "导入资料"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                aria-pressed={tab === value}
                onClick={() => setTab(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="text-button subtle-action"
            onClick={() => {
              setRenameValue(deck?.name ?? "");
              setShowDeckAdmin((v) => !v);
            }}
          >
            {showDeckAdmin ? "收起管理" : "管理资料库"}
          </button>
        </div>

        {showDeckAdmin ? (
          <div className="deck-admin-row">
            <div className="sync-row">
              <input
                value={newDeckName}
                onChange={(e) => setNewDeckName(e.target.value)}
                placeholder="新建空白资料库名称…"
              />
              <button
                type="button"
                className="btn-ghost btn-small"
                onClick={() => {
                  if (!newDeckName.trim()) return;
                  actions.createKnowledgeDeck(newDeckName.trim());
                  setNewDeckName("");
                }}
              >
                新建
              </button>
            </div>
            {deck ? (
              <div className="sync-row">
                <input
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  placeholder="重命名当前资料库…"
                />
                <button
                  type="button"
                  className="btn-ghost btn-small"
                  onClick={() => {
                    if (renameValue.trim()) actions.renameKnowledgeDeck(deck.id, renameValue.trim());
                  }}
                >
                  重命名
                </button>
                <button
                  type="button"
                  className="btn-ghost btn-small"
                  onClick={() => downloadText(`${deck.name}.md`, buildDeckMarkdown(deck), "text/markdown;charset=utf-8")}
                >
                  导出 .md
                </button>
                <button
                  type="button"
                  className="btn-danger btn-small"
                  onClick={() => {
                    if (window.confirm(`确定删除资料库「${deck.name}」及其背诵进度吗？`)) {
                      actions.deleteKnowledgeDeck(deck.id);
                    }
                  }}
                >
                  删除
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {tab === "study" ? (
        <>
          {sessionSummary ? (
            <section className="panel banner-ok">
              <h2>本轮背诵完成</h2>
              <p className="deck tight">
                共完成 {sessionSummary.doneCount} 次回忆：记住了 {sessionSummary.grades.good} 次 · 模糊{" "}
                {sessionSummary.grades.hard} 次 · 忘了重来 {sessionSummary.grades.again} 次。
              </p>
              <div className="page-actions">
                <button type="button" className="btn btn-small" onClick={() => setSessionSummary(null)}>
                  继续选择模式
                </button>
              </div>
            </section>
          ) : null}

          {!deck || deck.items.length === 0 ? (
            <section className="panel">
              <h2>先导入你的学习资料</h2>
              <p className="deck tight">
                支持直接粘贴 Markdown 笔记（用 <code>## 标题</code> 分条）、问答文本、CSV 或 JSON，也支持用{" "}
                <code>{"{{关键词}}"}</code> 制作挖空卡片。
              </p>
              <div className="page-actions">
                <button type="button" className="btn" onClick={() => setTab("import")}>
                  去导入资料
                </button>
                {deck ? (
                  <button type="button" className="btn-ghost" onClick={openNewItemModal}>
                    手动新建一条
                  </button>
                ) : null}
              </div>
            </section>
          ) : (
            <>
              <div className="stat-grid">
                <div className="stat">
                  <span>总知识点</span>
                  <strong>{stats.total}</strong>
                </div>
                <div className="stat">
                  <span>今日待复习</span>
                  <strong>{stats.due}</strong>
                </div>
                <div className="stat">
                  <span>未背过</span>
                  <strong>{stats.unseen}</strong>
                </div>
                <div className="stat">
                  <span>已掌握</span>
                  <strong>{stats.mastered}</strong>
                </div>
              </div>

              <section className="panel">
                <div className="pref-chips">
                  <span className="muted">展示方式：</span>
                  <div className="seg" role="group" aria-label="展示方式">
                    <button
                      type="button"
                      aria-pressed={cardStyle === "flashcard"}
                      onClick={() => setCardStyle("flashcard")}
                    >
                      闪卡背诵（看标题背全文）
                    </button>
                    <button
                      type="button"
                      aria-pressed={cardStyle === "cloze"}
                      onClick={() => setCardStyle("cloze")}
                    >
                      挖空自测（隐藏 {"{{关键词}}"}）
                    </button>
                  </div>
                </div>

                {chapters.length > 0 ? (
                  <div className="chip-row" style={{ marginTop: "0.75rem" }}>
                    <button
                      type="button"
                      className={`chip ${studyChapter === "" ? "is-active" : ""}`}
                      onClick={() => setStudyChapter("")}
                    >
                      全部章节
                    </button>
                    {chapters.map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        className={`chip ${studyChapter === ch ? "is-active" : ""}`}
                        onClick={() => setStudyChapter(ch)}
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                ) : null}
              </section>

              <div className="mode-grid">
                <button type="button" className="mode-card" onClick={() => startSession("due")}>
                  <strong>智能复习（推荐）</strong>
                  <span>优先安排到期与尚未掌握的知识点，最多 30 条一轮。</span>
                </button>
                <button
                  type="button"
                  className="mode-card"
                  disabled={stats.unseen === 0}
                  onClick={() => startSession("unseen")}
                >
                  <strong>只背未背过（{stats.unseen}）</strong>
                  <span>专注啃下还没背过的新知识点。</span>
                </button>
                <button type="button" className="mode-card" onClick={() => startSession("random")}>
                  <strong>随机抽背</strong>
                  <span>打乱顺序检验真实记忆，避免靠上下文顺下来。</span>
                </button>
                <button
                  type="button"
                  className="mode-card"
                  disabled={stats.starred === 0}
                  onClick={() => startSession("starred")}
                >
                  <strong>只背收藏（{stats.starred}）</strong>
                  <span>集中攻坚你标星的高频重点或考前必背项。</span>
                </button>
                <button type="button" className="mode-card" onClick={() => startSession("all")}>
                  <strong>顺序通背</strong>
                  <span>按导入顺序从头到尾过一遍当前范围。</span>
                </button>
                <button type="button" className="mode-card" onClick={() => setTab("import")}>
                  <strong>+ 导入更多资料</strong>
                  <span>支持 Markdown、纯文本、CSV、JSON 粘贴或上传文件。</span>
                </button>
              </div>
            </>
          )}
        </>
      ) : null}

      {tab === "browse" ? (
        <section className="panel">
          <div className="toolbar">
            <input
              className="search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索标题、正文、章节或标签…"
            />
            {deck ? (
              <button type="button" className="btn btn-small" onClick={openNewItemModal}>
                + 新建知识点
              </button>
            ) : null}
          </div>

          <div className="chip-row" style={{ marginTop: "0.7rem" }}>
            {(
              [
                ["all", "全部"],
                ["new", "未背过"],
                ["due", "待复习"],
                ["mastered", "已掌握"],
                ["starred", "已收藏"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`chip ${browseFilter === val ? "is-active" : ""}`}
                onClick={() => setBrowseFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>

          {chapters.length > 0 ? (
            <div className="chip-row" style={{ marginTop: "0.45rem" }}>
              <button
                type="button"
                className={`chip ${browseChapter === "" ? "is-active" : ""}`}
                onClick={() => setBrowseChapter("")}
              >
                全部章节
              </button>
              {chapters.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className={`chip ${browseChapter === ch ? "is-active" : ""}`}
                  onClick={() => setBrowseChapter(ch)}
                >
                  {ch}
                </button>
              ))}
            </div>
          ) : null}

          {filteredBrowseItems.length === 0 ? (
            <p className="muted" style={{ marginTop: "1rem" }}>
              当前筛选下没有知识点。
            </p>
          ) : (
            <ul className="note-list">
              {filteredBrowseItems.map((item, idx) => {
                const rec = deck ? state.knowledgeProgress[knowledgeKey(deck.id, item.id)] : undefined;
                const open = expandedId === item.id;
                const badge = !rec || rec.reviews === 0 ? "未背" : isMastered(rec) ? "已掌握" : isDue(rec, now) ? "待复习" : "记忆中";
                return (
                  <li key={item.id} className="note-row">
                    <div className="note-row-head" onClick={() => setExpandedId(open ? null : item.id)}>
                      <span className="note-idx">{idx + 1}</span>
                      <div className="note-row-main">
                        <strong>{item.title}</strong>
                        <span className="note-row-meta">
                          {item.chapter ? `${item.chapter} · ` : ""}
                          {badge}
                          {rec && rec.reviews > 0 ? ` · 背过 ${rec.reviews} 次` : ""}
                        </span>
                      </div>
                      <div className="note-row-actions" onClick={(e) => e.stopPropagation()}>
                        {deck ? (
                          <>
                            <button
                              type="button"
                              className={`star-btn ${rec?.starred ? "is-starred" : ""}`}
                              aria-label="收藏"
                              onClick={() => actions.toggleKnowledgeStar(deck.id, item.id)}
                            >
                              {rec?.starred ? "★" : "☆"}
                            </button>
                            <button
                              type="button"
                              className="text-button subtle-action"
                              onClick={() => openEditItemModal(item)}
                            >
                              编辑
                            </button>
                            <button
                              type="button"
                              className="text-button subtle-action"
                              onClick={() => actions.deleteKnowledgeItem(deck.id, item.id)}
                            >
                              删除
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                    {open ? (
                      <div className="note-row-detail">
                        <p className="note-row-content">{item.content.replace(/\{\{([^{}]+)\}\}/g, "【$1】")}</p>
                        {item.tip ? <p className="note-tip">口诀 / 提示：{item.tip}</p> : null}
                        {rec?.note ? <p className="muted">个人笔记：{rec.note}</p> : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      {tab === "import" ? (
        <section className="panel">
          <h2>导入知识点资料</h2>
          <p className="deck tight">
            直接把课程笔记、Markdown 提纲、问答文本、CSV/TSV 或 JSON 贴进来即可自动拆分成记忆卡片；用{" "}
            <code>{"{{关键词}}"}</code> 包裹的词会自动变成挖空题。
          </p>

          <div className="template-row">
            <button
              type="button"
              className="btn-ghost btn-small"
              onClick={() => downloadText("知识点模板.md", KNOWLEDGE_MD_TEMPLATE, "text/markdown;charset=utf-8")}
            >
              下载 Markdown 模板
            </button>
            <button
              type="button"
              className="btn-ghost btn-small"
              onClick={() => downloadText("知识点模板.json", KNOWLEDGE_JSON_TEMPLATE, "application/json")}
            >
              下载 JSON 模板
            </button>
            <button
              type="button"
              className="text-button subtle-action"
              onClick={() => handleParseImport(KNOWLEDGE_MD_TEMPLATE)}
            >
              填入示例看看效果
            </button>
          </div>

          <label
            className={`dropzone ${dragOver ? "is-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer.files[0];
              if (file) handleImportFile(file);
            }}
          >
            <input
              type="file"
              accept=".md,.txt,.csv,.tsv,.json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImportFile(file);
              }}
            />
            <strong>点击选择文件，或拖入 .md / .txt / .csv / .json</strong>
            <span>支持按 # 章节、## 知识点 自动拆分，也支持「标题：内容」或 Q/A 文本</span>
          </label>

          <textarea
            className="import-textarea"
            rows={8}
            value={importRaw}
            onChange={(e) => handleParseImport(e.target.value)}
            placeholder={`示例：\n# 第一章 细胞\n## 线粒体的功能\n细胞进行{{有氧呼吸}}的主要场所，合成{{ATP}}。\n口诀：双膜自DNA，供能动力厂`}
          />

          {importMessage ? <p className="diff-note">{importMessage}</p> : null}

          {importResult && importResult.items.length > 0 ? (
            <div className="import-preview-box">
              <p className="deck tight">
                已识别 <strong>{importResult.items.length}</strong> 条知识点（格式：{importResult.format.toUpperCase()}）
              </p>

              <div className="seg" role="group" aria-label="导入目标" style={{ marginBottom: "0.7rem" }}>
                <button
                  type="button"
                  aria-pressed={importMode === "new"}
                  onClick={() => setImportMode("new")}
                >
                  新建资料库
                </button>
                <button
                  type="button"
                  disabled={!deck}
                  aria-pressed={importMode === "append"}
                  onClick={() => setImportMode("append")}
                >
                  追加到当前{deck ? `（${deck.name}）` : ""}
                </button>
              </div>

              {importMode === "new" ? (
                <div className="sync-row" style={{ marginBottom: "0.75rem" }}>
                  <input
                    value={importDeckName}
                    onChange={(e) => setImportDeckName(e.target.value)}
                    placeholder="输入新资料库名称（例如：组织学重点）"
                  />
                </div>
              ) : null}

              <ul className="note-preview-list">
                {importResult.items.slice(0, 6).map((item, i) => (
                  <li key={item.id}>
                    <strong>
                      {i + 1}. {item.title}
                    </strong>
                    {item.chapter ? <span className="tag">{item.chapter}</span> : null}
                    <p>{item.content}</p>
                  </li>
                ))}
                {importResult.items.length > 6 ? (
                  <li className="muted">… 还有 {importResult.items.length - 6} 条将在导入后显示</li>
                ) : null}
              </ul>

              <div className="page-actions" style={{ marginTop: "0.9rem" }}>
                <button type="button" className="btn" onClick={commitKnowledgeImport}>
                  确认导入 {importResult.items.length} 条知识点
                </button>
                <button
                  type="button"
                  className="text-button subtle-action"
                  onClick={() => {
                    setImportRaw("");
                    setImportResult(null);
                  }}
                >
                  清空
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {editingItem ? (
        <div className="modal-back" role="dialog" aria-modal="true" aria-label="编辑知识点">
          <div className="modal">
            <h2>{editorTitle ? "编辑知识点" : "新建知识点"}</h2>
            <label className="field">
              <span>标题 / 提问（卡片正面）</span>
              <input
                value={editorTitle}
                onChange={(e) => setEditorTitle(e.target.value)}
                placeholder="例如：线粒体的核心功能"
              />
            </label>
            <label className="field">
              <span>核心内容（支持用 {"{{关键词}}"} 挖空）</span>
              <textarea
                rows={4}
                value={editorContent}
                onChange={(e) => setEditorContent(e.target.value)}
                placeholder="例如：线粒体是细胞进行{{有氧呼吸}}的主要场所…"
              />
            </label>
            <div className="field-row">
              <label className="field">
                <span>章节 / 分类</span>
                <input
                  value={editorChapter}
                  onChange={(e) => setEditorChapter(e.target.value)}
                  placeholder="可选"
                />
              </label>
              <label className="field">
                <span>标签（逗号分隔）</span>
                <input
                  value={editorTags}
                  onChange={(e) => setEditorTags(e.target.value)}
                  placeholder="例如：重点, 高频"
                />
              </label>
            </div>
            <label className="field">
              <span>口诀 / 助记提示（可选）</span>
              <input
                value={editorTip}
                onChange={(e) => setEditorTip(e.target.value)}
                placeholder="例如：双膜自DNA，供能动力厂"
              />
            </label>
            <div className="page-actions">
              <button type="button" className="btn" onClick={saveItemModal}>
                保存
              </button>
              <button type="button" className="text-button subtle-action" onClick={() => setEditingItem(null)}>
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
