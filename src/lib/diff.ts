export interface DiffSeg {
  type: "same" | "extra" | "missing";
  text: string;
}

export interface CharDiff {
  userSegs: DiffSeg[];
  stdSegs: DiffSeg[];
}

function pushSeg(list: DiffSeg[], type: DiffSeg["type"], ch: string) {
  const last = list[list.length - 1];
  if (last && last.type === type) last.text += ch;
  else list.push({ type, text: ch });
}

/** Character comparison used after a fill-in answer is marked wrong. */
export function diffChars(user: string, standard: string): CharDiff {
  const a = [...user.trim()];
  const b = [...standard.trim()];
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const userSegs: DiffSeg[] = [];
  const stdSegs: DiffSeg[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      pushSeg(userSegs, "same", a[i] ?? "");
      pushSeg(stdSegs, "same", b[j] ?? "");
      i += 1;
      j += 1;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      pushSeg(userSegs, "extra", a[i] ?? "");
      i += 1;
    } else {
      pushSeg(stdSegs, "missing", b[j] ?? "");
      j += 1;
    }
  }
  while (i < n) {
    pushSeg(userSegs, "extra", a[i] ?? "");
    i += 1;
  }
  while (j < m) {
    pushSeg(stdSegs, "missing", b[j] ?? "");
    j += 1;
  }
  return { userSegs, stdSegs };
}

export function keywordsOf(standard: string): string[] {
  return standard
    .split(/[\s,，;；、|/／]+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2);
}
