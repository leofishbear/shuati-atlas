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
import { buildDrill, isActiveMistake, masteryStatus } from "@/lib/stats";
import type { Question, QuestionType } from "@/lib/types";
import { progressKey } from "@/lib/types";

type Mode = "sequential" | "random" | "focus" | "mistakes" | "drill" | "single";

interface Session {
  mode: Mode;
  ids: string[];
  index: number;
  phase: "answer" | "review" | "summary";
  selected: string[];
  blanks: string[];
  autoCorrect: boolean;
  finalCorrect: boolean;
  perBlank: boolean[];
  override?: "as-correct" | "as-wrong";
  reasons: string[];
  note: string;
  log: Array<{ id: string; correct: boolean }>;
  message: string;
  noteText: string;
}

const MODE_LABEL: Record<Mode, string> = {
  sequential: "顺序刷题",
  random: "随机刷题",
  focus: "专项突破",
  mistakes: "错题重刷",
  drill: "今日纠错卷",
  single: "单题练习",
};

function shuffle(ids: string[]): string[] {
  const next = [...ids];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    const current = next[index]!;
    next[index] = next[swap]!;
    next[swap] = current;
  }
  return next;
}

export function PracticeView() {
  const params = useSearchParams();
  const { ready, state, activeBank, now, actions } = useAtlas();
  const [session, setSession] = useState<Session | null>(null);
  const [focusType, setFocusType] = useState<QuestionType | "all">("all");
  const [focusChapter, setFocusChapter] = useState("");
  const [focusTag, setFocusTag] = useState("");
  const [limit, setLimit] = useState(20);
  const [setupMessage, setSetupMessage] = useState("");
  const signatureRef = useRef("");

  const questions = activeBank?.questions ?? [];
  const byId = useMemo(() => new Map(questions.map((question) => [question.id, question])), [questions]);

  function queueFor(mode: Mode, qid: string | null): { ids: string[]; note: string } | null {
    if (!activeBank || !state) return null;
    if (mode === "single") {
      const question = qid ? byId.get(qid) : undefined;
      return question ? { ids: [question.id], note: "" } : { ids: [], note: "这道题不在当前题库里。" };
    }
    let pool = questions;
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
        note: mode === "mistakes" ? "当前题库没有活跃错题。" : "这个范围里没有题目。",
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
      message: "",
      noteText: built.note,
    });
  }

  const autoMode = params.get("mode");
  const autoQid = params.get("qid");
  const autostart = params.get("autostart") === "1";
  const signature = `${autoMode ?? ""}|${autoQid ?? ""}|${autostart ? "1" : ""}|${activeBank?.id ?? ""}`;

  useEffect(() => {
    if (!ready || !autostart || !autoMode) return;
    if (signatureRef.current === signature) return;
    signatureRef.current = signature;
    begin(autoMode as Mode, autoQid);
    // begin reads the latest bank via closure when the signature changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signature, autostart, autoMode, autoQid]);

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
              ? "下面是这一卷的对错。错题已经写进错题本，并按 1 天、3 天、7 天、15 天安排复习。"
              : "顺序、随机、专项、错题和今日纠错卷。单选用数字或字母，多选可以来回改，回车提交。"}
          </p>
        </header>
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
          onExit={() => setSession(null)}
        />
      ) : null}

      {!session && questions.length === 0 ? (
        <p className="callout">
          这个题库还是空的。
          <Link className="text-link" href="/import">
            去导入
          </Link>
        </p>
      ) : null}

      {!session ? (
        <section className="mode-grid">
          {(
            [
              ["sequential", "按目录顺序做完当前题库。"],
              ["random", "打乱之后抽一批。"],
              ["focus", "按章节、考点或题型收窄。"],
              ["mistakes", "只重刷还没攻克的错题。"],
              ["drill", "把到期题、错题和薄弱考点加权成一卷。"],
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
          <h2>专项和题量</h2>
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

function SessionRun({
  session,
  question,
  bankId,
  customTags,
  now,
  onChange,
  onCommit,
  onExit,
}: {
  session: Session;
  question: Question | null;
  bankId: string;
  customTags: string[];
  now: number;
  onChange: (next: Session) => void;
  onCommit: (session: Session, question: Question) => void;
  onExit: () => void;
}) {
  const { state } = useAtlas();
  const holder = useRef({ session, question, submit: () => {}, next: () => {}, toggle: (_letter: string) => {} });

  function submit() {
    const current = holder.current.session;
    const currentQuestion = holder.current.question;
    if (!currentQuestion || current.phase !== "answer") return;
    if (currentQuestion.type !== "blank" && current.selected.length === 0) {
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
      correct = gradeChoice(current.selected, currentQuestion.answer);
    }
    onChange({
      ...current,
      phase: "review",
      autoCorrect: correct,
      finalCorrect: correct,
      perBlank,
      override: undefined,
      message: "",
    });
  }

  function next() {
    const current = holder.current.session;
    const currentQuestion = holder.current.question;
    if (!currentQuestion || current.phase !== "review") return;
    onCommit(current, currentQuestion);
    const log = [...current.log, { id: currentQuestion.id, correct: current.finalCorrect }];
    const index = current.index + 1;
    if (index >= current.ids.length) {
      onChange({ ...current, phase: "summary", log, message: "" });
      return;
    }
    const upcomingId = current.ids[index];
    const upcoming = state?.banks.find((bank) => bank.id === bankId)?.questions.find((item) => item.id === upcomingId);
    const record = upcoming && state ? state.progress[progressKey(bankId, upcoming.id)] : undefined;
    onChange({
      ...current,
      index,
      phase: "answer",
      selected: [],
      blanks: blankSeed(upcoming),
      autoCorrect: false,
      finalCorrect: false,
      perBlank: [],
      override: undefined,
      reasons: record?.errorReasons ?? [],
      note: record?.note ?? "",
      log,
      message: "",
    });
  }

  function toggle(letter: string) {
    const current = holder.current.session;
    const currentQuestion = holder.current.question;
    if (!currentQuestion || current.phase !== "answer" || currentQuestion.type === "blank") return;
    const selected =
      currentQuestion.type === "single"
        ? current.selected[0] === letter
          ? []
          : [letter]
        : current.selected.includes(letter)
          ? current.selected.filter((item) => item !== letter)
          : [...current.selected, letter];
    onChange({ ...current, selected, message: "" });
  }

  holder.current = { session, question, submit, next, toggle };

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
      let letter = "";
      if (/^[A-H]$/.test(key)) letter = key;
      if (/^[1-8]$/.test(event.key)) letter = letterOf(Number(event.key) - 1);
      if (!letter) return;
      const index = letter.charCodeAt(0) - 65;
      if (index >= currentQuestion.options.length) return;
      event.preventDefault();
      holder.current.toggle(letter);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!question) {
    return <p className="empty">这道题已经不在题库里。</p>;
  }

  const record = state?.progress[progressKey(bankId, question.id)];
  const status = masteryStatus(record, now);
  const showNote = Boolean(record?.note) && (status === "wrong" || status === "due" || session.mode === "mistakes" || session.mode === "drill");

  return (
    <article className="session">
      <div className="session-top">
        <p className="kicker">
          {MODE_LABEL[session.mode]} · {session.index + 1} / {session.ids.length}
        </p>
        <button type="button" className="text-button" onClick={onExit}>
          结束本卷
        </button>
      </div>
      {session.noteText ? <p className="deck tight">{session.noteText}</p> : null}
      <div className="session-progress" aria-hidden="true">
        <span style={{ width: `${(session.index / session.ids.length) * 100}%` }} />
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
          onSubmit={submit}
        />
      ) : (
        <>
          <h1 className="question-stem">{question.stem}</h1>
          <div className="option-list" role={question.type === "single" ? "radiogroup" : "group"} aria-label="选项">
            {question.options.map((option, index) => {
              const letter = letterOf(index);
              const picked = session.selected.includes(letter);
              const isAnswer = question.answer.includes(letter);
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
                  key={letter}
                  type="button"
                  className={className}
                  aria-pressed={picked}
                  disabled={reviewed}
                  onClick={() => toggle(letter)}
                >
                  <span className="option-letter">{letter}</span>
                  <span>
                    {option}
                    {reviewed && picked && !isAnswer ? <small className="option-flag">你的选择 · 不正确</small> : null}
                    {reviewed && isAnswer ? <small className="option-flag ok">正确答案</small> : null}
                    {reviewed && question.distractors?.[letter] && (!isAnswer || picked) ? (
                      <small className="option-note">{question.distractors[letter]}</small>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="key-hint">键盘 {question.options.map((_, index) => letterOf(index)).join(" / ")} 或 1–{question.options.length} 切换，Enter 提交或下一题。</p>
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
        <ReviewPanel
          session={session}
          question={question}
          customTags={customTags}
          onChange={onChange}
          onNext={next}
        />
      ) : (
        <div className="modal-actions">
          <button type="button" className="btn" onClick={submit}>
            提交
          </button>
        </div>
      )}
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
  customTags,
  onChange,
  onNext,
}: {
  session: Session;
  question: Question;
  customTags: string[];
  onChange: (next: Session) => void;
  onNext: () => void;
}) {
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
      <p className="review-title">{session.finalCorrect ? "答对了" : "这题先记成错题"}</p>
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
          正确答案：{question.answer.join("、")}
          {session.selected.length > 0 ? ` · 你选了 ${session.selected.slice().sort().join("、")}` : ""}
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
      <label className="field">
        <span>防踩坑笔记</span>
        <textarea
          rows={3}
          value={session.note}
          onChange={(event) => onChange({ ...session, note: event.target.value })}
          placeholder="下次复习时，这则笔记会收在题目旁边。"
        />
      </label>
      <div className="modal-actions">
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
