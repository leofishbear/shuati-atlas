"use client";

import { useEffect, useId, useState } from "react";
import { countBlanks } from "@/lib/parse";
import { splitSynonyms } from "@/lib/grade";
import { letterOf } from "@/lib/format";
import type { Question, QuestionType } from "@/lib/types";
import { uid } from "@/lib/types";

interface OptionRow {
  text: string;
  correct: boolean;
}

function rowsFromQuestion(question: Question | null): OptionRow[] {
  if (!question || question.type === "blank") {
    return [
      { text: "", correct: true },
      { text: "", correct: false },
      { text: "", correct: false },
      { text: "", correct: false },
    ];
  }
  return question.options.map((text, index) => ({
    text,
    correct: question.answer.includes(letterOf(index)),
  }));
}

function blankFields(question: Question | null): string[] {
  if (!question || question.type !== "blank") return ["", ""];
  const lists = question.accepts ?? question.answer.map((item) => [item]);
  return lists.map((list) => list.join("|"));
}

export function QuestionEditor({
  initial,
  onClose,
  onSave,
}: {
  initial: Question | null;
  onClose: () => void;
  onSave: (question: Question) => void;
}) {
  const titleId = useId();
  const [type, setType] = useState<QuestionType>(initial?.type ?? "single");
  const [stem, setStem] = useState(initial?.stem ?? "");
  const [options, setOptions] = useState<OptionRow[]>(() => rowsFromQuestion(initial));
  const [blanks, setBlanks] = useState<string[]>(() => blankFields(initial));
  const [explanation, setExplanation] = useState(initial?.explanation ?? "");
  const [chapter, setChapter] = useState(initial?.chapter ?? "");
  const [tags, setTags] = useState(initial?.tags.join("、") ?? "");
  const [error, setError] = useState("");

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function setTypeAndShape(next: QuestionType) {
    setType(next);
    if (next === "single") {
      const first = options.findIndex((option) => option.correct);
      setOptions(options.map((option, index) => ({ ...option, correct: index === Math.max(first, 0) })));
    }
  }

  function save() {
    const cleanStem = stem.trim();
    if (!cleanStem) {
      setError("先写题干。");
      return;
    }
    const tagList = tags
      .split(/[,，、;；]/)
      .map((tag) => tag.trim())
      .filter(Boolean);
    if (type === "blank") {
      const detected = countBlanks(cleanStem);
      const slots = detected > 0 ? detected : Math.max(blanks.map((item) => item.trim()).filter(Boolean).length, 1);
      const accepts = Array.from({ length: slots }, (_, index) => splitSynonyms((blanks[index] ?? "").trim()));
      if (accepts.some((list) => list.length === 0)) {
        setError("每个空都要有答案。同义答案用 | 分开。");
        return;
      }
      onSave({
        id: initial?.id ?? uid("q"),
        type: "blank",
        stem: cleanStem,
        options: [],
        answer: accepts.map((list) => list[0] ?? ""),
        accepts,
        explanation: explanation.trim(),
        chapter: chapter.trim(),
        tags: tagList,
      });
      return;
    }
    const usable = options.map((option) => ({ ...option, text: option.text.trim() })).filter((option) => option.text);
    if (usable.length < 2) {
      setError("选择题至少留两个选项。");
      return;
    }
    let correct = usable.map((option, index) => (option.correct ? letterOf(index) : "")).filter(Boolean);
    if (type === "single") correct = correct.slice(0, 1);
    if (correct.length === 0) {
      setError("勾出正确答案。");
      return;
    }
    onSave({
      id: initial?.id ?? uid("q"),
      type: type === "multiple" || correct.length > 1 ? "multiple" : "single",
      stem: cleanStem,
      options: usable.map((option) => option.text),
      answer: correct.sort(),
      explanation: explanation.trim(),
      chapter: chapter.trim(),
      tags: tagList,
      distractors: initial?.distractors,
    });
  }

  const detectedBlanks = countBlanks(stem);
  const blankRows = detectedBlanks > 0 ? Math.max(detectedBlanks, 1) : Math.max(blanks.length, 1);

  return (
    <div className="modal-back" role="presentation" onMouseDown={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <p className="kicker">{initial ? "修订" : "新题"}</p>
        <h2 id={titleId}>{initial ? "改这一题" : "手工加一题"}</h2>
        <div className="seg" role="group" aria-label="题型">
          {(
            [
              ["single", "单选"],
              ["multiple", "多选"],
              ["blank", "填空"],
            ] as const
          ).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={type === value} onClick={() => setTypeAndShape(value)}>
              {label}
            </button>
          ))}
        </div>
        <label className="field">
          <span>题干</span>
          <textarea value={stem} onChange={(event) => setStem(event.target.value)} rows={4} placeholder="填空用 ____ 、（ ）或【】标出空。" />
        </label>
        {type === "blank" ? (
          <div className="field">
            <span>答案</span>
            {Array.from({ length: blankRows }, (_, index) => (
              <label key={index} className="blank-edit">
                <span>第 {index + 1} 空</span>
                <input
                  value={blanks[index] ?? ""}
                  onChange={(event) => {
                    const next = [...blanks];
                    while (next.length < blankRows) next.push("");
                    next[index] = event.target.value;
                    setBlanks(next);
                  }}
                  placeholder="标准答案，同义用 | 分开"
                />
              </label>
            ))}
            {detectedBlanks === 0 ? (
              <button type="button" className="btn-ghost btn-small" onClick={() => setBlanks([...blanks, ""])}>
                再加一个空
              </button>
            ) : null}
          </div>
        ) : (
          <div className="field">
            <span>{type === "multiple" ? "选项，可多选正确项" : "选项，选择一个正确项"}</span>
            {options.map((option, index) => (
              <div key={index} className="option-edit">
                <button
                  type="button"
                  className="letter-toggle"
                  aria-pressed={option.correct}
                  onClick={() => {
                    setOptions(
                      options.map((item, itemIndex) => {
                        if (type === "single") return { ...item, correct: itemIndex === index };
                        return itemIndex === index ? { ...item, correct: !item.correct } : item;
                      }),
                    );
                  }}
                >
                  {letterOf(index)}
                </button>
                <input
                  value={option.text}
                  aria-label={`选项 ${letterOf(index)}`}
                  onChange={(event) =>
                    setOptions(options.map((item, itemIndex) => (itemIndex === index ? { ...item, text: event.target.value } : item)))
                  }
                />
                {options.length > 2 ? (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setOptions(options.filter((_, itemIndex) => itemIndex !== index))}
                  >
                    移除
                  </button>
                ) : null}
              </div>
            ))}
            {options.length < 8 ? (
              <button type="button" className="btn-ghost btn-small" onClick={() => setOptions([...options, { text: "", correct: false }])}>
                加选项
              </button>
            ) : null}
          </div>
        )}
        <label className="field">
          <span>解析</span>
          <textarea value={explanation} onChange={(event) => setExplanation(event.target.value)} rows={3} />
        </label>
        <div className="split-fields">
          <label className="field">
            <span>章节</span>
            <input value={chapter} onChange={(event) => setChapter(event.target.value)} />
          </label>
          <label className="field">
            <span>考点</span>
            <input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="用顿号分开" />
          </label>
        </div>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={save}>
            保存到当前题库
          </button>
          <button type="button" className="btn-ghost" onClick={onClose}>
            取消
          </button>
        </div>
      </div>
    </div>
  );
}
