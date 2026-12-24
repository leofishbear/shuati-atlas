"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { DiffBlock } from "./DiffBlock";
import { ReasonPicker } from "./ReasonPicker";
import { useAtlas } from "./AtlasProvider";
import { gradeBlanks, gradeChoice } from "@/lib/grade";
import { letterOf, TYPE_LABEL } from "@/lib/format";
import { splitStem } from "@/lib/parse";
import {
  clearSavedSession,
  loadCustomQueue,
  loadInstantSingle,
  loadSavedSession,
  loadShuffleOptions,
  saveActiveSession,
  saveInstantSingle,
  saveShuffleOptions,
  type AnswerSnapshot,
  type PracticeMode as Mode,
  type PracticeSession as Session,
  type SavedSessionEntry,
} from "@/lib/sessionStore";
import { buildDrill, isActiveMistake, masteryStatus } from "@/lib/stats";
import type { Question, QuestionType } from "@/lib/types";
import { progressKey } from "@/lib/types";

const MODE_LABEL: Record<Mode, string> = {
  sequential: "顺序刷题",
  unseen: "只刷未刷",
  starred: "只刷收藏",
  random: "随机刷题",
  focus: "专项突破",
  mistakes: "错题重刷",
  drill: "今日纠错卷",
  custom: "专项筛选卷",
  single: "单题练习",
};

function shuffle<T>(items: T[]): T[] {
  const next = [...items];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    const current = next[index]!;
    next[index] = next[swap]!;
    next[swap] = current;
  }
  return next;
}

function buildOptionOrders(ids: string[], byId: Map<string, Question>, enabled: boolean): Record<string, number[]> {
  if (!enabled) return {};
  const orders: Record<string, number[]> = {};
  for (const id of ids) {
    const q = byId.get(id);
    if (!q || q.type === "blank" || q.options.length < 2) continue;
    orders[id] = shuffle(q.options.map((_, i) => i));
  }
  return orders;
}

export function PracticeView() {
  const params = useSearchParams();
  const { ready, state, activeBank, now, actions } = useAtlas();
  const [session, setSession] = useState<Session | null>(null);
  const [savedEntry, setSavedEntry] = useState<SavedSessionEntry | null>(null);
  const [instantSingle, setInstantSingle] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [focusType, setFocusType] = useState<QuestionType | "all">("all");
  const [focusChapter, setFocusChapter] = useState("");
  const [focusTag, setFocusTag] = useState("");
  const [limit, setLimit] = useState(20);
  const [setupMessage, setSetupMessage] = useState("");
  const signatureRef = useRef("");
  const prevBankIdRef = useRef<string | null>(null);

  const questions = activeBank?.questions ?? [];
  const byId = useMemo(() => new Map(questions.map((question) => [question.id, question])), [questions]);
  const validIds = useMemo(() => new Set(questions.map((question) => question.id)), [questions]);

  useEffect(() => {
    setInstantSingle(loadInstantSingle());
    setShuffleOptions(loadShuffleOptions());
  }, []);

  function toggleInstantSingle() {
    setInstantSingle((prev) => {
      const next = !prev;
      saveInstantSingle(next);
      return next;
    });
  }

  function toggleShuffleOptions() {
    setShuffleOptions((prev) => {
      const next = !prev;
      saveShuffleOptions(next);
      return next;
    });
  }

  const { unseenCount, starredCount } = useMemo(() => {
    if (!activeBank || !state) return { unseenCount: 0, starredCount: 0 };
    let unseen = 0;
    let starred = 0;
    for (const question of activeBank.questions) {
      const rec = state.progress[progressKey(activeBank.id, question.id)];
      if (masteryStatus(rec, now) === "new") unseen += 1;
      if (rec?.starred) starred += 1;
    }
    return { unseenCount: unseen, starredCount: starred };
  }, [activeBank, state, now]);

  useEffect(() => {
    if (!ready || !activeBank) return;
    if (prevBankIdRef.current !== null && prevBankIdRef.current !== activeBank.id) {
      setSession(null);
      setSetupMessage("");
    }
    prevBankIdRef.current = activeBank.id;
    setSavedEntry(loadSavedSession(activeBank.id, validIds));
  }, [ready, activeBank, validIds]);

  useEffect(() => {
    if (!activeBank || !session) return;
    if (session.mode === "single") return;
    if (session.phase === "summary") {
      clearSavedSession(activeBank.id);
      setSavedEntry(null);
      return;
    }
    saveActiveSession(activeBank.id, session);
    setSavedEntry({ bankId: activeBank.id, savedAt: Date.now(), session });
  }, [activeBank, session]);

  function queueFor(mode: Mode, qid: string | null): { ids: string[]; note: string } | null {
    if (!activeBank || !state) return null;
    if (mode === "single") {
      const question = qid ? byId.get(qid) : undefined;
      return question ? { ids: [question.id], note: "" } : { ids: [], note: "这道题不在当前题库里。" };
    }
    if (mode === "custom") {
      const custom = loadCustomQueue(activeBank.id);
      const ids = (custom?.ids ?? []).filter((id) => validIds.has(id));
      if (ids.length === 0) return { ids: [], note: "未找到筛选队列，请从错题本或诊断页重新发起。" };
      return { ids, note: custom?.note ?? "" };
    }
    let pool = questions;
    if (mode === "unseen") {
      pool = questions.filter((question) => masteryStatus(state.progress[progressKey(activeBank.id, question.id)], now) === "new");
    }
    if (mode === "starred") {
      pool = questions.filter((question) => Boolean(state.progress[progressKey(activeBank.id, question.id)]?.starred));
    }
    if (mode === "focus") {
      pool = questions.filter((question) => {
        if (focusType !== "all" && question.type !== focusType) return false;
        if (focusChapter && question.chapter !== focusChapter) return false;
        if (focusTag && !question.tags.includes(focusTag)) return false;
        return true;
      });
    }
    if (mode === "mistakes") {
      pool = questions.filter((question) => isActiveMistake(state.progress[progressKey(activeBank.id, question.id)]));
    }
    if (mode === "drill") {
      const drill = buildDrill(activeBank, state.progress, Date.now());
      return { ids: drill.ids, note: drill.note };
    }
    let ids = pool.map((question) => question.id);
    if (mode === "random" || mode === "focus") ids = shuffle(ids);
    if ((mode === "random" || mode === "focus") && limit > 0) ids = ids.slice(0, limit);
    if (ids.length === 0) {
      return {
        ids: [],
        note:
          mode === "unseen"
            ? "当前题库里的题目都已经刷过了。"
            : mode === "starred"
              ? "当前题库还没有收藏的重点题。"
              : mode === "mistakes"
                ? "当前题库没有活跃错题。"
                : "这个范围里没有题目。",
      };
    }
    return { ids, note: "" };
  }

  function begin(mode: Mode, qid: string | null) {
    const built = queueFor(mode, qid);
    if (!built || built.ids.length === 0) {
      setSetupMessage(built?.note || "没有可做的题。");
      setSession(null);
      return;
    }
    const first = byId.get(built.ids[0] ?? "");
    const record = first && activeBank ? state?.progress[progressKey(activeBank.id, first.id)] : undefined;
    const useShuffle = loadShuffleOptions();
    setSetupMessage(built.note);
    setSession({
      mode,
      ids: built.ids,
      index: 0,
      phase: "answer",
      selected: [],
      blanks: blankSeed(first),
      autoCorrect: false,
      finalCorrect: false,
      perBlank: [],
      reasons: record?.errorReasons ?? [],
      note: record?.note ?? "",
      log: [],
      answers: {},
      optionOrders: buildOptionOrders(built.ids, byId, useShuffle),
      message: "",
      noteText: built.note,
    });
  }

  function resumeSaved() {
    if (!activeBank) return;
    const latest = loadSavedSession(activeBank.id, validIds);
    if (!latest) {
      setSavedEntry(null);
      setSetupMessage("没有可继续的刷题进度。");
      return;
    }
    setSetupMessage("");
    setSession(latest.session);
  }

  function discardSaved() {
    if (!activeBank) return;
    clearSavedSession(activeBank.id);
    setSavedEntry(null);
  }

  const autoMode = params.get("mode");
  const autoQid = params.get("qid");
  const autostart = params.get("autostart") === "1";
  const autoResume = params.get("resume") === "1";
  const signature = `${autoMode ?? ""}|${autoQid ?? ""}|${autostart ? "1" : ""}|${autoResume ? "1" : ""}|${activeBank?.id ?? ""}`;

  useEffect(() => {
    if (!ready || !activeBank) return;
    if (signatureRef.current === signature) return;
    signatureRef.current = signature;
    if (autoResume) {
      const latest = loadSavedSession(activeBank.id, validIds);
      if (latest) {
        setSetupMessage("");
        setSession(latest.session);
        return;
      }
    }
    if (autostart && autoMode) {
      begin(autoMode as Mode, autoQid);
    }
    // begin reads the latest bank via closure when the signature changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signature, autostart, autoResume, autoMode, autoQid, activeBank]);

  if (!ready || !state) {
    return (
      <div className="loading-copy">
        <p className="kicker">练习</p>
        <h1>刷题</h1>
        <p className="deck">正在准备试卷。</p>
      </div>
    );
  }

  if (!activeBank) {
    return (
      <div className="loading-copy">
        <p className="kicker">练习</p>
        <h1>刷题</h1>
        <p className="deck">还没有题库。先导入你自己的题目，再开始刷。</p>
        <div className="page-actions">
          <Link className="btn" href="/import">
            导入题库
          </Link>
        </div>
      </div>
    );
  }

  const chapters = [...new Set(questions.map((question) => question.chapter).filter(Boolean))];
  const tags = [...new Set(questions.flatMap((question) => question.tags))];

  return (
    <>
      {!session || session.phase === "summary" ? (
        <header className="page-head">
          <p className="kicker">{activeBank.name}</p>
          <h1>{session?.phase === "summary" ? "这一卷做完了" : "刷题"}</h1>
          <p className="deck">
            {session?.phase === "summary"
              ? "错题已自动收进错题本，并按 1 / 3 / 7 / 15 天安排复习。"
              : "中途退出会自动记住进度，手机端支持判分后左滑下一题、右滑回看上一题。"}
          </p>
        </header>
      ) : null}

      {!session && savedEntry ? (
        <section className="resume-banner" aria-label="继续上次刷题">
          <div className="resume-copy">
            <strong>继续上次进度 · {MODE_LABEL[savedEntry.session.mode]}</strong>
            <span className="num">
              停在第 {savedEntry.session.index + 1} / {savedEntry.session.ids.length} 题
              {savedEntry.session.log.length > 0 ? ` · 已完成 ${savedEntry.session.log.length} 题` : ""}
            </span>
          </div>
          <div className="resume-actions">
            <button type="button" className="btn btn-small" onClick={resumeSaved}>
              继续刷题
            </button>
            <button type="button" className="text-button subtle-action" onClick={discardSaved}>
              放弃
            </button>
          </div>
        </section>
      ) : null}

      {session?.phase === "summary" ? (
        <Summary session={session} questions={byId} bankId={activeBank.id} onAgain={() => begin(session.mode, session.ids[0] ?? null)} onClose={() => setSession(null)} />
      ) : null}

      {session && session.phase !== "summary" ? (
        <SessionRun
          session={session}
          question={byId.get(session.ids[session.index] ?? "") ?? null}
          bankId={activeBank.id}
          customTags={state.customReasonTags}
          now={now}
          instantSingle={instantSingle}
          onToggleInstantSingle={toggleInstantSingle}
          onToggleStar={(questionId) => actions.toggleStar(activeBank.id, questionId)}
          onChange={(next) => setSession(next)}
          onCommit={(current, question) => {
            actions.commitReview({
              bankId: activeBank.id,
              questionId: question.id,
              correct: current.finalCorrect,
              selected: current.selected,
              blanks: current.blanks,
              correctLetters: question.type === "blank" ? [] : question.answer,
              override: current.override,
              reasons: current.finalCorrect ? [] : current.reasons,
              note: current.note,
            });
          }}
          onUpdateMeta={(questionId, patch) => {
            actions.updateMistake(activeBank.id, questionId, patch);
          }}
          onExit={() => setSession(null)}
        />
      ) : null}

      {!session ? (
        <section className="mode-grid">
          {(
            [
              ["unseen", unseenCount > 0 ? `还有 ${unseenCount} 题从未刷过，按顺序刷完。` : "当前题库的题目已全部刷过。"],
              ["sequential", "按目录顺序做完当前题库。"],
              ["random", "打乱之后抽一批练习。"],
              ["starred", starredCount > 0 ? `集中重刷已标星收藏的 ${starredCount} 道重点题。` : "还没有标星收藏的重点题。"],
              ["mistakes", "只重刷还没攻克的错题。"],
              ["drill", "把到期题、错题和薄弱考点加权成一卷。"],
              ["focus", "按下方章节、考点或题型收窄范围。"],
            ] as const
          ).map(([mode, desc]) => (
            <button key={mode} type="button" className="mode-card" onClick={() => begin(mode, null)}>
              <strong>{MODE_LABEL[mode]}</strong>
              <span>{desc}</span>
            </button>
          ))}
        </section>
      ) : null}

      {!session && setupMessage ? <p className="callout">{setupMessage}</p> : null}

      {!session ? (
        <div className="panel focus-panel">
          <div className="panel-head-row">
            <h2>专项与偏好</h2>
            <div className="pref-chips">
              <button
                type="button"
                className="chip"
                aria-pressed={instantSingle}
                onClick={toggleInstantSingle}
              >
                单选即判：{instantSingle ? "开" : "关"}
              </button>
              <button
                type="button"
                className="chip"
                aria-pressed={shuffleOptions}
                onClick={toggleShuffleOptions}
              >
                打乱选项：{shuffleOptions ? "开" : "关"}
              </button>
            </div>
          </div>
          <div className="split-fields">
            <label className="field">
              <span>题型</span>
              <select value={focusType} onChange={(event) => setFocusType(event.target.value as QuestionType | "all")}>
                <option value="all">不限</option>
                <option value="single">单选</option>
                <option value="multiple">多选</option>
                <option value="blank">填空</option>
              </select>
            </label>
            <label className="field">
              <span>章节</span>
              <select value={focusChapter} onChange={(event) => setFocusChapter(event.target.value)}>
                <option value="">不限</option>
                {chapters.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>考点</span>
              <select value={focusTag} onChange={(event) => setFocusTag(event.target.value)}>
                <option value="">不限</option>
                {tags.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>随机 / 专项题量</span>
              <input
                className="num"
                inputMode="numeric"
                value={limit}
                onChange={(event) => setLimit(Math.max(1, Math.min(200, Number(event.target.value) || 1)))}
              />
            </label>
          </div>
        </div>
      ) : null}
    </>
  );
}

function blankSeed(question: Question | undefined): string[] {
  if (!question || question.type !== "blank") return [];
  const detected = splitStem(question.stem).filter((part) => part.kind === "blank").length;
  const count = Math.max(detected, question.accepts?.length ?? question.answer.length, 1);
  return Array.from({ length: count }, () => "");
}

function upsertLog(log: Array<{ id: string; correct: boolean }>, id: string, correct: boolean) {
  const index = log.findIndex((item) => item.id === id);
  if (index === -1) return [...log, { id, correct }];
  return log.map((item, i) => (i === index ? { id, correct } : item));
}

function SessionRun({
  session,
  question,
  bankId,
  customTags,
  now,
  instantSingle,
  onToggleInstantSingle,
  onToggleStar,
  onChange,
  onCommit,
  onUpdateMeta,
  onExit,
}: {
  session: Session;
  question: Question | null;
  bankId: string;
  customTags: string[];
  now: number;
  instantSingle: boolean;
  onToggleInstantSingle: () => void;
  onToggleStar: (questionId: string) => void;
  onChange: (next: Session) => void;
  onCommit: (session: Session, question: Question) => void;
  onUpdateMeta: (questionId: string, patch: { reasons?: string[]; note?: string }) => void;
  onExit: () => void;
}) {
  const { state } = useAtlas();
  const [sheetOpen, setSheetOpen] = useState(false);
  const reviewRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const holder = useRef({
    session,
    question,
    instantSingle,
    displayOrder: [] as number[],
    submit: (_overrideSelected?: string[]) => {},
    next: () => {},
    goTo: (_idx: number) => {},
    toggle: (_origLetter: string) => {},
  });

  // Compute display order for options (supports shuffled options while storing original letters)
  const displayOrder = useMemo(() => {
    if (!question || question.type === "blank") return [];
    const custom = session.optionOrders?.[question.id];
    if (custom && custom.length === question.options.length) return custom;
    return question.options.map((_, i) => i);
  }, [question, session.optionOrders]);

  function origToDisplayLetter(origLetter: string): string {
    const origIdx = origLetter.charCodeAt(0) - 65;
    const pos = displayOrder.indexOf(origIdx);
    return pos >= 0 ? letterOf(pos) : origLetter;
  }

  function snapshotOf(current: Session, committed: boolean): AnswerSnapshot {
    return {
      selected: current.selected,
      blanks: current.blanks,
      autoCorrect: current.autoCorrect,
      finalCorrect: current.finalCorrect,
      perBlank: current.perBlank,
      override: current.override,
      reasons: current.reasons,
      note: current.note,
      committed,
    };
  }

  function flushCurrent(current: Session, currentQuestion: Question | null): {
    answers: Record<string, AnswerSnapshot>;
    log: Array<{ id: string; correct: boolean }>;
  } {
    const answers: Record<string, AnswerSnapshot> = { ...(current.answers ?? {}) };
    let log = current.log;
    if (currentQuestion && current.phase === "review") {
      const existing = answers[currentQuestion.id];
      if (!existing?.committed) {
        onCommit(current, currentQuestion);
      } else {
        onUpdateMeta(currentQuestion.id, {
          reasons: current.finalCorrect ? [] : current.reasons,
          note: current.note,
        });
      }
      answers[currentQuestion.id] = snapshotOf(current, true);
      log = upsertLog(log, currentQuestion.id, current.finalCorrect);
    }
    return { answers, log };
  }

  function submit(overrideSelected?: string[]) {
    const current = holder.current.session;
    const currentQuestion = holder.current.question;
    if (!currentQuestion || current.phase !== "answer") return;
    const picked = overrideSelected ?? current.selected;
    if (currentQuestion.type !== "blank" && picked.length === 0) {
      onChange({ ...current, message: "先选择选项，再提交。" });
      return;
    }
    if (currentQuestion.type === "blank" && current.blanks.every((value) => !value.trim())) {
      onChange({ ...current, message: "先填至少一个空。空着的空会算错，但整题空白不会直接记。" });
      return;
    }
    let correct = false;
    let perBlank: boolean[] = [];
    if (currentQuestion.type === "blank") {
      const graded = gradeBlanks(current.blanks, currentQuestion.accepts ?? currentQuestion.answer.map((item) => [item]));
      correct = graded.correct;
      perBlank = graded.perBlank;
    } else {
      correct = gradeChoice(picked, currentQuestion.answer);
    }
    const nextSession: Session = {
      ...current,
      selected: picked,
      phase: "review",
      autoCorrect: correct,
      finalCorrect: correct,
      perBlank,
      override: undefined,
      message: "",
    };
    const answers = { ...(current.answers ?? {}), [currentQuestion.id]: snapshotOf(nextSession, false) };
    onChange({ ...nextSession, answers });
  }

  function goTo(targetIndex: number) {
    const current = holder.current.session;
    const currentQuestion = holder.current.question;
    if (targetIndex < 0 || targetIndex >= current.ids.length) return;
    if (targetIndex === current.index) {
      setSheetOpen(false);
      return;
    }
    const { answers, log } = flushCurrent(current, currentQuestion);
    const targetId = current.ids[targetIndex]!;
    const target = state?.banks.find((bank) => bank.id === bankId)?.questions.find((item) => item.id === targetId);
    const saved = answers[targetId];
    setSheetOpen(false);

    if (saved) {
      onChange({
        ...current,
        index: targetIndex,
        phase: "review",
        selected: saved.selected,
        blanks: saved.blanks,
        autoCorrect: saved.autoCorrect,
        finalCorrect: saved.finalCorrect,
        perBlank: saved.perBlank,
        override: saved.override,
        reasons: saved.reasons,
        note: saved.note,
        log,
        answers,
        message: "",
      });
    } else {
      const record = target && state ? state.progress[progressKey(bankId, target.id)] : undefined;
      onChange({
        ...current,
        index: targetIndex,
        phase: "answer",
        selected: [],
        blanks: blankSeed(target),
        autoCorrect: false,
        finalCorrect: false,
        perBlank: [],
        override: undefined,
        reasons: record?.errorReasons ?? [],
        note: record?.note ?? "",
        log,
        answers,
        message: "",
      });
    }
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function next() {
    const current = holder.current.session;
    const currentQuestion = holder.current.question;
    if (!currentQuestion || current.phase !== "review") return;
    const { answers, log } = flushCurrent(current, currentQuestion);
    const index = current.index + 1;
    if (index >= current.ids.length) {
      onChange({ ...current, phase: "summary", log, answers, message: "" });
      if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    goTo(index);
  }

  function toggle(origLetter: string) {
    const current = holder.current.session;
    const currentQuestion = holder.current.question;
    if (!currentQuestion || current.phase !== "answer" || currentQuestion.type === "blank") return;
    if (currentQuestion.type === "single" && holder.current.instantSingle) {
      submit([origLetter]);
      return;
    }
    const selected =
      currentQuestion.type === "single"
        ? current.selected[0] === origLetter
          ? []
          : [origLetter]
        : current.selected.includes(origLetter)
          ? current.selected.filter((item) => item !== origLetter)
          : [...current.selected, origLetter];
    onChange({ ...current, selected, message: "" });
  }

  holder.current = { session, question, instantSingle, displayOrder, submit, next, goTo, toggle };

  useEffect(() => {
    if (!instantSingle || !question || question.type !== "single") return;
    if (session.phase !== "answer" || session.selected.length === 0) return;
    holder.current.submit(session.selected);
  }, [instantSingle, question, session.phase, session.selected]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(target?.isContentEditable);
      if (event.key === "Enter") {
        if (typing) return;
        event.preventDefault();
        if (holder.current.session.phase === "answer") holder.current.submit();
        else if (holder.current.session.phase === "review") holder.current.next();
        return;
      }
      if (typing || holder.current.session.phase !== "answer") return;
      const currentQuestion = holder.current.question;
      if (!currentQuestion || currentQuestion.type === "blank") return;
      const key = event.key.toUpperCase();
      let displayIdx = -1;
      if (/^[A-H]$/.test(key)) displayIdx = key.charCodeAt(0) - 65;
      if (/^[1-8]$/.test(event.key)) displayIdx = Number(event.key) - 1;
      if (displayIdx < 0 || displayIdx >= holder.current.displayOrder.length) return;
      const origIdx = holder.current.displayOrder[displayIdx]!;
      event.preventDefault();
      holder.current.toggle(letterOf(origIdx));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!question) {
    return <p className="empty">这道题已经不在题库里。</p>;
  }

  const record = state?.progress[progressKey(bankId, question.id)];
  const status = masteryStatus(record, now);
  const starred = Boolean(record?.starred);
  const showNote = Boolean(record?.note) && (status === "wrong" || status === "due" || session.mode === "mistakes" || session.mode === "drill");
  const isLast = session.index + 1 >= session.ids.length;
  const canSubmit =
    question.type === "blank"
      ? session.blanks.some((value) => value.trim().length > 0)
      : session.selected.length > 0;
  const answersMap = session.answers ?? {};
  const answeredCount = Object.keys(answersMap).length;
  const displayAnswers = question.answer.map(origToDisplayLetter).sort();
  const displaySelected = session.selected.map(origToDisplayLetter).sort();

  function handleReviewChange(nextSession: Session) {
    if (!question) {
      onChange(nextSession);
      return;
    }
    const existing = answersMap[question.id];
    const updatedAnswers: Record<string, AnswerSnapshot> = {
      ...answersMap,
      [question.id]: snapshotOf(nextSession, Boolean(existing?.committed)),
    };
    const updatedLog = existing?.committed ? upsertLog(nextSession.log, question.id, nextSession.finalCorrect) : nextSession.log;
    onChange({ ...nextSession, answers: updatedAnswers, log: updatedLog });
  }

  function handleTouchStart(event: React.TouchEvent<HTMLElement>) {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) {
      touchStartRef.current = null;
      return;
    }
    const t = event.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  }

  function handleTouchEnd(event: React.TouchEvent<HTMLElement>) {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const t = event.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    if (dx < 0 && session.phase === "review") {
      next();
    } else if (dx > 0 && session.index > 0) {
      goTo(session.index - 1);
    }
  }

  return (
    <article className="session" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
      <div className="session-top">
        <button
          type="button"
          className="sheet-trigger num"
          aria-expanded={sheetOpen}
          onClick={() => setSheetOpen((open) => !open)}
        >
          <span>
            {MODE_LABEL[session.mode]} · {session.index + 1} / {session.ids.length}
          </span>
          <span className="sheet-caret" aria-hidden="true">
            {sheetOpen ? "▴" : "▾"}
          </span>
        </button>

        <div className="session-top-actions">
          <button
            type="button"
            className={starred ? "star-btn is-starred" : "star-btn"}
            aria-pressed={starred}
            aria-label={starred ? "取消收藏" : "标星收藏"}
            title={starred ? "取消收藏" : "标星收藏"}
            onClick={() => onToggleStar(question.id)}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill={starred ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="12 2.8 14.9 8.7 21.4 9.6 16.7 14.2 17.8 20.6 12 17.5 6.2 20.6 7.3 14.2 2.6 9.6 9.1 8.7 12 2.8" />
            </svg>
          </button>
          {question.type === "single" ? (
            <button
              type="button"
              className="mini-toggle"
              aria-pressed={instantSingle}
              onClick={onToggleInstantSingle}
              title="开启后单选题点击选项直接判分"
            >
              即判：{instantSingle ? "开" : "关"}
            </button>
          ) : null}
          {session.index > 0 ? (
            <button type="button" className="text-button subtle-action" onClick={() => goTo(session.index - 1)}>
              上一题
            </button>
          ) : null}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              flushCurrent(session, question);
              onExit();
            }}
          >
            {session.mode === "single" ? "返回" : "暂存退出"}
          </button>
        </div>
      </div>

      {sheetOpen ? (
        <div className="sheet-panel" role="region" aria-label="答题卡">
          <div className="sheet-panel-head">
            <span className="num">
              答题卡 · 已答 {answeredCount} / {session.ids.length}
            </span>
            <span className="sheet-legend">
              <i className="dot is-ok" /> 对
              <i className="dot is-bad" /> 错
              <i className="dot" /> 未答
            </span>
          </div>
          <div className="sheet-grid">
            {session.ids.map((id, idx) => {
              const snap = answersMap[id];
              const isCurrent = idx === session.index;
              const cls = [
                "sheet-cell",
                "num",
                isCurrent ? "is-current" : "",
                snap ? (snap.finalCorrect ? "is-ok" : "is-bad") : "",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <button
                  key={`${id}-${idx}`}
                  type="button"
                  className={cls}
                  aria-current={isCurrent ? "step" : undefined}
                  onClick={() => goTo(idx)}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {session.noteText ? <p className="deck tight">{session.noteText}</p> : null}
      <div className="session-progress" aria-hidden="true">
        <span style={{ width: `${((session.index + (session.phase === "review" ? 1 : 0)) / session.ids.length) * 100}%` }} />
      </div>
      <p className="q-meta">
        <span className="type-pill">{TYPE_LABEL[question.type]}</span>
        {question.chapter ? <span>{question.chapter}</span> : null}
        {question.tags.map((tag) => (
          <span key={tag}>#{tag}</span>
        ))}
      </p>
      {question.type === "blank" ? (
        <BlankStem
          question={question}
          values={session.blanks}
          disabled={session.phase !== "answer"}
          onChange={(blanks) => onChange({ ...session, blanks, message: "" })}
          onSubmit={() => submit()}
        />
      ) : (
        <>
          <h1 className="question-stem">{question.stem}</h1>
          <div className="option-list" role={question.type === "single" ? "radiogroup" : "group"} aria-label="选项">
            {displayOrder.map((origIndex, displayIndex) => {
              const displayLetter = letterOf(displayIndex);
              const origLetter = letterOf(origIndex);
              const option = question.options[origIndex] ?? "";
              const picked = session.selected.includes(origLetter);
              const isAnswer = question.answer.includes(origLetter);
              const reviewed = session.phase === "review";
              const className = [
                "option",
                picked ? "is-picked" : "",
                reviewed && isAnswer ? "is-correct" : "",
                reviewed && picked && !isAnswer ? "is-wrong" : "",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <button
                  key={`${question.id}-${origLetter}`}
                  type="button"
                  className={className}
                  aria-pressed={picked}
                  disabled={reviewed}
                  onClick={() => toggle(origLetter)}
                >
                  <span className="option-letter">{displayLetter}</span>
                  <span>
                    {option}
                    {reviewed && picked && !isAnswer ? <small className="option-flag">你的选择 · 不正确</small> : null}
                    {reviewed && isAnswer ? <small className="option-flag ok">正确答案</small> : null}
                    {reviewed && question.distractors?.[origLetter] && (!isAnswer || picked) ? (
                      <small className="option-note">{question.distractors[origLetter]}</small>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="key-hint">
            键盘 {displayOrder.map((_, index) => letterOf(index)).join(" / ")} 或 1–{displayOrder.length}
            {question.type === "single" && instantSingle ? " 点选即判" : " 切换"}，Enter {session.phase === "review" ? "下一题" : "提交"}。
          </p>
        </>
      )}

      {showNote && session.phase === "answer" ? (
        <details className="note-box">
          <summary>你上次留下的防踩坑笔记</summary>
          <p>{record?.note}</p>
        </details>
      ) : null}

      {session.message ? (
        <p className="form-error" role="alert">
          {session.message}
        </p>
      ) : null}

      {session.phase === "review" ? (
        <div ref={reviewRef}>
          <ReviewPanel
            key={question.id}
            session={session}
            question={question}
            displayAnswers={displayAnswers}
            displaySelected={displaySelected}
            customTags={customTags}
            onChange={handleReviewChange}
            onNext={next}
          />
        </div>
      ) : (
        <div className="modal-actions desktop-action-row">
          {!(question.type === "single" && instantSingle && session.selected.length === 0) ? (
            <button type="button" className="btn" onClick={() => submit()}>
              提交
            </button>
          ) : null}
        </div>
      )}

      {/* Mobile sticky action bar */}
      <div className="session-dock" role="region" aria-label="快捷操作">
        {session.phase === "review" ? (
          <>
            <span className={session.finalCorrect ? "dock-status is-ok" : "dock-status is-bad"}>
              {session.finalCorrect ? "答对了" : question.type === "blank" ? "记为错题" : `答案 ${displayAnswers.join("、")}`}
            </span>
            <div className="dock-btns">
              <button
                type="button"
                className="btn-ghost btn-small"
                onClick={() => reviewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
              >
                解析
              </button>
              <button type="button" className="btn" onClick={next}>
                {isLast ? "看结果" : "下一题"}
              </button>
            </div>
          </>
        ) : question.type === "single" && instantSingle && session.selected.length === 0 ? (
          <>
            <span className="dock-status">点选选项直接判分</span>
            <div className="dock-btns">
              {session.index > 0 ? (
                <button type="button" className="btn-ghost btn-small" onClick={() => goTo(session.index - 1)}>
                  上一题
                </button>
              ) : null}
              <button type="button" className="btn-ghost btn-small" onClick={() => setSheetOpen((open) => !open)}>
                答题卡
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="dock-status">
              {question.type === "blank"
                ? canSubmit
                  ? "已填写"
                  : "请填写答案"
                : displaySelected.length > 0
                  ? `已选 ${displaySelected.join("、")}`
                  : question.type === "multiple"
                    ? "可多选"
                    : "请选择一项"}
            </span>
            <button type="button" className="btn" onClick={() => submit()}>
              提交答案
            </button>
          </>
        )}
      </div>
    </article>
  );
}

function BlankStem({
  question,
  values,
  disabled,
  onChange,
  onSubmit,
}: {
  question: Question;
  values: string[];
  disabled: boolean;
  onChange: (values: string[]) => void;
  onSubmit: () => void;
}) {
  const parts = splitStem(question.stem);
  const inline = parts.some((part) => part.kind === "blank");
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  function setAt(index: number, value: string) {
    const next = [...values];
    while (next.length <= index) next.push("");
    next[index] = value;
    onChange(next);
  }

  function onKey(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const next = inputs.current[index + 1];
    if (next) next.focus();
    else onSubmit();
  }

  if (!inline) {
    return (
      <>
        <h1 className="question-stem">{question.stem}</h1>
        <ol className="blank-list">
          {values.map((value, index) => (
            <li key={index}>
              <label>
                第 {index + 1} 空
                <input
                  ref={(node) => {
                    inputs.current[index] = node;
                  }}
                  value={value}
                  disabled={disabled}
                  onChange={(event) => setAt(index, event.target.value)}
                  onKeyDown={(event) => onKey(index, event)}
                />
              </label>
            </li>
          ))}
        </ol>
      </>
    );
  }

  return (
    <div className="question-stem stem-rich">
      {parts.map((part, index) =>
        part.kind === "text" ? (
          <span key={index}>{part.text}</span>
        ) : (
          <input
            key={index}
            ref={(node) => {
              inputs.current[part.index] = node;
            }}
            className="blank-input"
            aria-label={`第 ${part.index + 1} 空`}
            value={values[part.index] ?? ""}
            disabled={disabled}
            onChange={(event) => setAt(part.index, event.target.value)}
            onKeyDown={(event) => onKey(part.index, event)}
          />
        ),
      )}
    </div>
  );
}

function ReviewPanel({
  session,
  question,
  displayAnswers,
  displaySelected,
  customTags,
  onChange,
  onNext,
}: {
  session: Session;
  question: Question;
  displayAnswers: string[];
  displaySelected: string[];
  customTags: string[];
  onChange: (next: Session) => void;
  onNext: () => void;
}) {
  const [noteOpen, setNoteOpen] = useState(() => Boolean(session.note.trim()));
  const accepts = question.accepts ?? question.answer.map((item) => [item]);
  function setFinal(correct: boolean) {
    onChange({
      ...session,
      finalCorrect: correct,
      override: correct === session.autoCorrect ? undefined : correct ? "as-correct" : "as-wrong",
    });
  }

  return (
    <div className={session.finalCorrect ? "review banner-ok" : "review banner-bad"} aria-live="polite">
      <div className="review-head">
        <p className="review-title">{session.finalCorrect ? "答对了" : "这题先记成错题"}</p>
        <button type="button" className="btn btn-small desktop-inline-next" onClick={onNext}>
          {session.index + 1 >= session.ids.length ? "看本卷结果" : "下一题"}
        </button>
      </div>
      {question.type === "blank" ? (
        <>
          {accepts.map((list, index) =>
            session.perBlank[index] ? (
              <p key={index}>
                <span className="diff-label">第 {index + 1} 空</span>
                {session.blanks[index]} · 与可接受答案一致
              </p>
            ) : (
              <DiffBlock key={index} user={session.blanks[index] ?? ""} accepts={list} />
            ),
          )}
          <div className="override">
            <button type="button" className={session.finalCorrect ? "btn-moss" : "btn-ghost"} onClick={() => setFinal(true)}>
              算我答对
            </button>
            <button type="button" className={!session.finalCorrect ? "btn-danger" : "btn-ghost"} onClick={() => setFinal(false)}>
              仍记为错题
            </button>
          </div>
          <p className="diff-note">意思对了但用词不同，就点「算我答对」。自动判对、你仍觉得不稳，就点「仍记为错题」。</p>
        </>
      ) : (
        <p>
          正确答案：{displayAnswers.join("、")}
          {displaySelected.length > 0 ? ` · 你选了 ${displaySelected.join("、")}` : ""}
        </p>
      )}
      {question.explanation ? (
        <div className="explain">
          <span>解析</span>
          <p>{question.explanation}</p>
        </div>
      ) : null}
      {!session.finalCorrect ? (
        <ReasonPicker selected={session.reasons} customTags={customTags} onChange={(reasons) => onChange({ ...session, reasons })} />
      ) : null}

      {noteOpen ? (
        <label className="field">
          <span>防踩坑笔记</span>
          <textarea
            rows={2}
            value={session.note}
            onChange={(event) => onChange({ ...session, note: event.target.value })}
            placeholder="下次复习时，这则笔记会收在题目旁边。"
          />
        </label>
      ) : (
        <div className="note-toggle-row">
          <button type="button" className="text-button subtle-action" onClick={() => setNoteOpen(true)}>
            + 写条防踩坑笔记
          </button>
        </div>
      )}

      <div className="modal-actions desktop-action-row">
        <button type="button" className="btn" onClick={onNext}>
          {session.index + 1 >= session.ids.length ? "看本卷结果" : "下一题"}
        </button>
      </div>
    </div>
  );
}

function Summary({
  session,
  questions,
  onAgain,
  onClose,
}: {
  session: Session;
  questions: Map<string, Question>;
  bankId: string;
  onAgain: () => void;
  onClose: () => void;
}) {
  const correct = session.log.filter((item) => item.correct).length;
  const rate = session.log.length > 0 ? Math.round((correct / session.log.length) * 100) : 0;
  return (
    <section className="summary">
      <div className="stat-grid">
        <div className="stat">
          <span>题量</span>
          <b className="num">{session.log.length}</b>
        </div>
        <div className="stat tone-ok">
          <span>答对</span>
          <b className="num">{correct}</b>
        </div>
        <div className="stat tone-bad">
          <span>答错</span>
          <b className="num">{session.log.length - correct}</b>
        </div>
        <div className="stat">
          <span>正确率</span>
          <b className="num">{rate}%</b>
        </div>
      </div>
      <ol className="ledger">
        {session.log.map((item, index) => {
          const question = questions.get(item.id);
          return (
            <li key={`${item.id}-${index}`} className="q-row">
              <span className={item.correct ? "q-no num ok-num" : "q-no num"}>{String(index + 1).padStart(2, "0")}</span>
              <div className="q-copy">
                <span className="q-stem">{question?.stem ?? "题目已删除"}</span>
                <span className="q-meta">{item.correct ? "答对" : "已记入错题"}</span>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="page-actions">
        <button type="button" className="btn" onClick={onAgain}>
          再来一组
        </button>
        <Link className="btn-ghost" href="/mistakes">
          去错题本
        </Link>
        <Link className="btn-ghost" href="/diagnostics">
          看诊断
        </Link>
        <button type="button" className="text-button" onClick={onClose}>
          返回选题
        </button>
      </div>
    </section>
  );
}
