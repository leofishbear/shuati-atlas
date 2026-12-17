import type { Metadata } from "next";
import { Suspense } from "react";
import { PracticeView } from "@/components/PracticeView";

export const metadata: Metadata = { title: "刷题" };

export default function PracticePage() {
  return (
    <Suspense
      fallback={
        <div className="loading-copy">
          <p className="kicker">练习</p>
          <h1>刷题</h1>
          <p className="deck">正在准备试卷。</p>
        </div>
      }
    >
      <PracticeView />
    </Suspense>
  );
}
