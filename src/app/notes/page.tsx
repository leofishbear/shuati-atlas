import type { Metadata } from "next";
import { Suspense } from "react";
import { NotesView } from "@/components/NotesView";

export const metadata: Metadata = { title: "背诵" };

export default function NotesPage() {
  return (
    <Suspense
      fallback={
        <div className="loading-copy">
          <p className="kicker">记忆</p>
          <h1>知识点背诵</h1>
          <p className="deck">正在准备资料库…</p>
        </div>
      }
    >
      <NotesView />
    </Suspense>
  );
}
