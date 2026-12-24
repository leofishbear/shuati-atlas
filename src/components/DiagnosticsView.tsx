"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatPercent } from "@/lib/format";
import { saveCustomQueue } from "@/lib/sessionStore";
import { accuracyTrend, bankStats, blankSlips, buildDrill, reasonBreakdown, weakGroups } from "@/lib/stats";
import { useAtlas } from "./AtlasProvider";

export function DiagnosticsView() {
  const router = useRouter();
  const { ready, state, activeBank, now } = useAtlas();
  if (!ready || !state) {
    return (
      <div className="loading-copy">
        <p className="kicker">诊断</p>
        <h1>薄弱诊断</h1>
        <p className="deck">正在汇总这一册的错处。</p>
      </div>
    );
  }

  if (!activeBank) {
    return (
      <div className="loading-copy">
        <p className="kicker">诊断</p>
        <h1>薄弱诊断</h1>
        <p className="deck">还没有题库。导入并做过题之后，这里会汇总正确率和薄弱处。</p>
        <div className="page-actions">
          <Link className="btn" href="/import">
            导入题库
          </Link>
        </div>
      </div>
    );
  }

  const stats = bankStats(activeBank, state.progress, now);
  const trend = accuracyTrend(activeBank, state.progress, now);
  const chapters = weakGroups(activeBank, state.progress, "chapter");
  const tags = weakGroups(activeBank, state.progress, "tag").slice(0, 8);
  const reasons = reasonBreakdown(activeBank, state.progress);
  const slips = blankSlips(activeBank, state.progress);
  const drill = buildDrill(activeBank, state.progress, now);
  const maxAttempts = Math.max(1, ...trend.map((day) => day.attempts));
  const maxReason = Math.max(1, ...reasons.map((item) => item.questions));

  function drillGroup(kind: "chapter" | "tag", name: string) {
    if (!activeBank) return;
    const ids = activeBank.questions
      .filter((question) => (kind === "chapter" ? question.chapter === name : question.tags.includes(name)))
      .map((question) => question.id);
    if (ids.length === 0) return;
    const label = kind === "chapter" ? `薄弱章节：${name}` : `薄弱考点：#${name}`;
    saveCustomQueue(activeBank.id, ids, `${label}，共 ${ids.length} 题。`);
    router.push("/practice?mode=custom&autostart=1");
  }

  return (
    <>
      <header className="page-head">
        <p className="kicker">{activeBank.name}</p>
        <h1>薄弱诊断</h1>
        <p className="deck">点击任意薄弱章节或考点，可直接组卷突击练习。</p>
      </header>

      <section className="stat-grid" aria-label="总览">
        <div className="stat">
          <span>作答</span>
          <b className="num">{stats.attempts}</b>
        </div>
        <div className="stat tone-ok">
          <span>正确率</span>
          <b className="num">{formatPercent(stats.accuracy)}</b>
        </div>
        <div className="stat tone-bad">
          <span>活跃错题</span>
          <b className="num">{stats.activeMistakes}</b>
        </div>
        <div className="stat tone-due">
          <span>待复习</span>
          <b className="num">{stats.due}</b>
        </div>
        <div className="stat">
          <span>已攻克</span>
          <b className="num">{stats.mastered}</b>
        </div>
      </section>

      <section className="panel">
        <h2>近 14 日正确率</h2>
        <div className="trend" aria-label="十四天作答">
          {trend.map((day) => {
            const height = day.attempts === 0 ? 8 : Math.max(18, Math.round((day.attempts / maxAttempts) * 96));
            const rate = day.attempts > 0 ? day.correct / day.attempts : 0;
            return (
              <div key={day.start} className="trend-col">
                <div className="trend-bar" style={{ height }}>
                  <span style={{ height: `${Math.round(rate * 100)}%` }} />
                </div>
                <b className="num">{day.attempts > 0 ? `${Math.round(rate * 100)}` : "·"}</b>
                <small>{day.label}</small>
              </div>
            );
          })}
        </div>
        <p className="diff-note">柱高是当天题量，绿色是其中答对的比例。数字是正确率，不带百分号。</p>
      </section>

      <div className="diag-grid">
        <RateList
          title="薄弱章节"
          rows={chapters}
          empty="还没有按章节累计的作答。"
          onDrill={(name) => drillGroup("chapter", name)}
        />
        <RateList
          title="薄弱考点"
          rows={tags}
          empty="考点上的错次还不够排成一列。"
          onDrill={(name) => drillGroup("tag", name)}
        />
      </div>

      <section className="panel">
        <h2>错因</h2>
        {reasons.length === 0 ? (
          <p className="empty">做错之后给题目标上错因，这里才会分开概念混淆、审题粗心和关键词漏写。</p>
        ) : (
          <ul className="bar-list">
            {reasons.map((item) => (
              <li key={item.name}>
                <span>{item.name}</span>
                <span className="bar" aria-hidden="true">
                  <i style={{ width: `${(item.questions / maxReason) * 100}%` }} />
                </span>
                <b className="num">
                  {item.questions} 题 · {item.errors} 次
                </b>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <h2>填空常写错的地方</h2>
        {slips.length === 0 ? (
          <p className="empty">填空题里还没有留下写错的原文。</p>
        ) : (
          <ul className="slip-list">
            {slips.map((slip) => (
              <li key={slip.text}>
                <span>{slip.text}</span>
                <b className="num">× {slip.count}</b>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="callout drill-callout">
        <h2>个性化纠错卷</h2>
        <p>{drill.note}</p>
        {drill.ids.length > 0 ? (
          <Link className="btn" href="/practice?mode=drill&autostart=1">
            生成个性化纠错卷
          </Link>
        ) : (
          <Link className="btn-ghost" href="/practice">
            先去刷题
          </Link>
        )}
      </section>
    </>
  );
}

function RateList({
  title,
  rows,
  empty,
  onDrill,
}: {
  title: string;
  rows: Array<{ name: string; attempts: number; wrong: number; rate: number }>;
  empty: string;
  onDrill: (name: string) => void;
}) {
  const ranked = [...rows].sort((a, b) => b.rate - a.rate || b.wrong - a.wrong).slice(0, 6);
  return (
    <section className="panel">
      <h2>{title}</h2>
      {ranked.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        <ol className="rate-list">
          {ranked.map((row) => (
            <li key={row.name}>
              <span>{row.name}</span>
              <span className="rate-right">
                <b className="num">{formatPercent(row.rate)}</b>
                <button type="button" className="text-button subtle-action" onClick={() => onDrill(row.name)}>
                  去练 →
                </button>
              </span>
              <small>
                错 {row.wrong} / 作答 {row.attempts}
              </small>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
