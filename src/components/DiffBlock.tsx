import { diffChars, keywordsOf, type DiffSeg } from "@/lib/diff";
import { normalizeAnswer } from "@/lib/grade";

function Segments({ segments, kind }: { segments: DiffSeg[]; kind: "user" | "standard" }) {
  if (segments.length === 0) return <span className="diff-empty">（空）</span>;
  return (
    <>
      {segments.map((segment, index) => (
        <span
          key={`${segment.type}-${index}`}
          className={segment.type === "same" ? undefined : kind === "user" ? "diff-extra" : "diff-missing"}
        >
          {segment.text}
        </span>
      ))}
    </>
  );
}

export function DiffBlock({ user, accepts }: { user: string; accepts: string[] }) {
  const standard = accepts[0] ?? "";
  const diff = diffChars(user.trim() || "（空）", standard);
  const keywords = keywordsOf(standard);
  const normalizedUser = normalizeAnswer(user);

  return (
    <div className="diff">
      <p>
        <span className="diff-label">你的答案</span>
        <Segments segments={user.trim() ? diff.userSegs : []} kind="user" />
      </p>
      <p>
        <span className="diff-label">标准答案</span>
        <Segments segments={diff.stdSegs} kind="standard" />
      </p>
      {keywords.length > 1 ? (
        <p className="keyword-row">
          {keywords.map((keyword) => {
            const hit = normalizedUser.includes(normalizeAnswer(keyword));
            return (
              <span key={keyword} className={hit ? "keyword hit" : "keyword miss"}>
                {hit ? "写到" : "漏了"} {keyword}
              </span>
            );
          })}
        </p>
      ) : null}
      {accepts.length > 1 ? <p className="diff-note">也可接受：{accepts.slice(1).join("、")}</p> : null}
      <p className="diff-note">比对时已忽略首尾空格、全角半角和大小写。标红是多写的字，绿色下划线是还缺的字。</p>
    </div>
  );
}
