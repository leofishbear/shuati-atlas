"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { formatWhen, TYPE_LABEL } from "@/lib/format";
import { saveCustomQueue } from "@/lib/sessionStore";
import { isActiveMistake, topWrongOptions } from "@/lib/stats";
import type { MasteryThreshold, Question, QuestionType } from "@/lib/types";
import { PRESET_REASONS, progressKey } from "@/lib/types";
import { useAtlas } from "./AtlasProvider";
import { ReasonPicker } from "./ReasonPicker";

type SortKey = "errors" | "recent" | "due";

export function MistakeBook() {
  const router = useRouter();
  const { ready, state, activeBank, actions } = useAtlas();
  const [reason, setReason] = useState("");
  const [chapter, setChapter] = useState("");
  const [tag, setTag] = useState("");
  const [type, setType] = useState<QuestionType | "all">("all");
  const [sort, setSort] = useState<SortKey>("errors");
  const [showMastered, setShowMastered] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const rows = useMemo(() => {
    if (!state || !activeBank) return [];
    const list = activeBank.questions
      .map((question) => ({ question, record: state.progress[progressKey(activeBank.id, question.id)] }))
      .filter(({ record }) => {
        if (!record || record.errorCount === 0) return false;
        if (showMastered) return record.mastered || isActiveMistake(record);
        return isActiveMistake(record);
      })
      .filter(({ question, record }) => {
        if (type !== "all" && question.type !== type) return false;
        if (chapter && question.chapter !== chapter) return false;
        if (tag && !question.tags.includes(tag)) return false;
        if (reason && !record?.errorReasons.includes(reason)) return false;
        return true;
      });
    list.sort((a, b) => {
      if (sort === "recent") return (b.record?.lastErrorAt ?? 0) - (a.record?.lastErrorAt ?? 0);
      if (sort === "due") return (a.record?.nextReviewAt ?? Infinity) - (b.record?.nextReviewAt ?? Infinity);
      return (b.record?.errorCount ?? 0) - (a.record?.errorCount ?? 0);
    });
    return list;
  }, [state, activeBank, reason, chapter, tag, type, sort, showMastered]);

  if (!ready || !state) {
    return (
      <div className="loading-copy">
        <p className="kicker">勘误</p>
        <h1>错题本</h1>
        <p className="deck">正在翻到错题。</p>
      </div>
    );
  }

  if (!activeBank) {
    return (
      <div className="loading-copy">
        <p className="kicker">勘误</p>
        <h1>错题本</h1>
        <p className="deck">还没有题库。导入并做过题之后，错题会出现在这里。</p>
        <div className="page-actions">
          <Link className="btn" href="/import">
            导入题库
          </Link>
        </div>
      </div>
    );
  }

  const chapters = unique(activeBank.questions.map((question) => question.chapter));
  const tags = unique(activeBank.questions.flatMap((question) => question.tags));
  const reasons = unique([
    ...PRESET_REASONS,
    ...state.customReasonTags,
    ...Object.values(state.progress).flatMap((record) => record.errorReasons),
  ]);

  function startFilteredPractice() {
    if (!activeBank || rows.length === 0) return;
    const summaryParts = [
      reason ? `错因：${reason}` : "",
      type !== "all" ? TYPE_LABEL[type] : "",
      chapter,
      tag ? `#${tag}` : "",
    ].filter(Boolean);
    const note =
      summaryParts.length > 0
        ? `按错题本筛选组卷（${summaryParts.join(" · ")}），共 ${rows.length} 题。`
        : `按错题本当前排序组卷，共 ${rows.length} 题。`;
    saveCustomQueue(
      activeBank.id,
      rows.map((item) => item.question.id),
      note,
    );
    router.push("/practice?mode=custom&autostart=1");
  }

  return (
    <>
      <header className="page-head">
        <p className="kicker">{activeBank.name}</p>
        <h1>错题本</h1>
        <p className="deck">
          连续答对 {state.settings.masteryThreshold} 次，题目会离开活跃错题，标成已攻克。错因和防踩坑笔记会在下次复习时出现。
        </p>
      </header>

      <section className="panel">
        <h2>攻克标准</h2>
        <div className="seg" role="group" aria-label="连续答对几次后移出错题本">
          {([2, 3] as MasteryThreshold[]).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={state.settings.masteryThreshold === value}
              onClick={() => actions.setThreshold(value)}
            >
              连续答对 {value} 次
            </button>
          ))}
        </div>
        <p className="diff-note">错题复习间隔是 1 天、3 天、7 天、15 天。再错就回到 1 天。</p>
      </section>

      <div className="facets panel">
        <div className="facet">
          <span className="facet-name">错因</span>
          <div className="facet-options">
            <button type="button" className="chip" aria-pressed={reason === ""} onClick={() => setReason("")}>
              全部
            </button>
            {reasons.map((item) => (
              <button key={item} type="button" className="chip" aria-pressed={reason === item} onClick={() => setReason(item)}>
                {item}
              </button>
            ))}
          </div>
        </div>
        <div className="facet">
          <span className="facet-name">范围</span>
          <div className="facet-options">
            <select value={type} onChange={(event) => setType(event.target.value as QuestionType | "all")} aria-label="题型">
              <option value="all">全部题型</option>
              <option value="single">单选</option>
              <option value="multiple">多选</option>
              <option value="blank">填空</option>
            </select>
            <select value={chapter} onChange={(event) => setChapter(event.target.value)} aria-label="章节">
              <option value="">全部章节</option>
              {chapters.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <select value={tag} onChange={(event) => setTag(event.target.value)} aria-label="考点">
              <option value="">全部考点</option>
              {tags.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} aria-label="排序">
              <option value="errors">按错误次数</option>
              <option value="recent">按最近做错</option>
              <option value="due">按复习时间</option>
            </select>
            <button type="button" className="chip" aria-pressed={showMastered} onClick={() => setShowMastered((value) => !value)}>
              包含已攻克
            </button>
          </div>
        </div>
      </div>

      <div className="result-head">
        <strong>
          {showMastered ? "错过的题" : "活跃错题"} <span className="num">({rows.length})</span>
        </strong>
        {rows.length > 0 ? (
          <button type="button" className="btn btn-small" onClick={startFilteredPractice}>
            重刷当前这 {rows.length} 题
          </button>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <p className="empty">这一栏是空的。做错过的题会出现在这里。</p>
      ) : (
        <ol className="ledger mistake-list">
          {rows.map(({ question, record }) => {
            const open = openId === question.id;
            const wrongs = topWrongOptions(record);
            const history = (record?.history ?? []).filter((item) => !item.correct).slice(-6).reverse();
            return (
              <li key={question.id} className="mistake-card">
                <button type="button" className="mistake-toggle" aria-expanded={open} onClick={() => setOpenId(open ? null : question.id)}>
                  <span className="q-stem">{question.stem}</span>
                  <span className="q-meta">
                    <span className="type-pill">{TYPE_LABEL[question.type]}</span>
                    {question.chapter ? <span>{question.chapter}</span> : null}
                    <span className="num">错 {record?.errorCount ?? 0} 次</span>
                    <span>连续对 {record?.streak ?? 0}</span>
                    {record?.mastered ? <span className="badge badge-mastered">已攻克</span> : <span className="badge badge-due">复习 {formatWhen(record?.nextReviewAt)}</span>}
                  </span>
                </button>
                {open && record ? (
                  <MistakeDetail
                    question={question}
                    wrongs={wrongs}
                    history={history.map((item) => ({
                      at: item.at,
                      selected: item.selected,
                      blanks: item.blanks,
                    }))}
                    reasons={record.errorReasons}
                    note={record.note}
                    customTags={state.customReasonTags}
                    onSave={(patch) => actions.updateMistake(activeBank.id, question.id, patch)}
                  />
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      {rows.length > 0 ? (
        <p className="page-actions">
          <button type="button" className="btn" onClick={startFilteredPractice}>
            重刷当前这 {rows.length} 题
          </button>
        </p>
      ) : null}
    </>
  );
}

function MistakeDetail({
  question,
  wrongs,
  history,
  reasons,
  note,
  customTags,
  onSave,
}: {
  question: Question;
  wrongs: Array<{ letter: string; count: number }>;
  history: Array<{ at: number; selected: string[]; blanks: string[] }>;
  reasons: string[];
  note: string;
  customTags: string[];
  onSave: (patch: { reasons?: string[]; note?: string }) => void;
}) {
  const [draftReasons, setDraftReasons] = useState(reasons);
  const [draftNote, setDraftNote] = useState(note);
  const standard =
    question.type === "blank"
      ? (question.accepts ?? question.answer.map((item) => [item])).map((list, index) => `第 ${index + 1} 空：${list.join(" / ")}`).join("；")
      : question.answer
          .map((letter) => {
            const index = letter.charCodeAt(0) - 65;
            return `${letter}. ${question.options[index] ?? ""}`;
          })
          .join("　");

  return (
    <div className="mistake-detail">
      <p>
        <span className="diff-label">标准答案</span>
        {standard}
      </p>
      {wrongs.length > 0 ? (
        <p>
          <span className="diff-label">常误选</span>
          {wrongs.map((item) => `${item.letter} × ${item.count}`).join("，")}
        </p>
      ) : null}
      {history.length > 0 ? (
        <ul className="history">
          {history.map((item) => (
            <li key={item.at}>
              <span className="num">{formatWhen(item.at)}</span>
              {question.type === "blank" ? item.blanks.filter(Boolean).join(" ／ ") || "（空）" : item.selected.join("、") || "未选"}
            </li>
          ))}
        </ul>
      ) : null}
      {question.explanation ? <p className="explain-inline">{question.explanation}</p> : null}
      <ReasonPicker
        selected={draftReasons}
        customTags={customTags}
        onChange={(next) => {
          setDraftReasons(next);
          onSave({ reasons: next });
        }}
      />
      <label className="field">
        <span>防踩坑笔记</span>
        <textarea
          rows={3}
          value={draftNote}
          onChange={(event) => setDraftNote(event.target.value)}
          onBlur={() => onSave({ note: draftNote })}
        />
      </label>
      <Link className="text-link" href={`/practice?mode=single&qid=${question.id}&autostart=1`}>
        只练这一题
      </Link>
    </div>
  );
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}
