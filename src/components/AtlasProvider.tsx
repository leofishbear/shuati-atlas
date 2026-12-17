"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { readBackup } from "@/lib/backup";
import { mergeBackup, replaceState } from "@/lib/state";
import {
  commitReview,
  createBank,
  createInitialState,
  deleteBank,
  deleteQuestion,
  importQuestions,
  renameBank,
  resetSampleBank,
  restoreMissingSamples,
  setActiveBank,
  setMasteryThreshold,
  updateMistakeMeta,
  upsertQuestion,
  type ReviewCommit,
} from "@/lib/state";
import { flushState, loadState, saveState } from "@/lib/storage";
import type { AppState, Bank, MasteryThreshold, Question } from "@/lib/types";

interface ReviewInput extends Omit<ReviewCommit, "now"> {}

interface AtlasActions {
  setActiveBank: (bankId: string) => void;
  createBank: (name: string, id?: string) => void;
  renameBank: (bankId: string, name: string) => void;
  deleteBank: (bankId: string) => void;
  restoreSamples: () => void;
  resetSample: (bankId: string) => void;
  saveQuestion: (bankId: string, question: Question) => void;
  deleteQuestion: (bankId: string, questionId: string) => void;
  importQuestions: (bankId: string, questions: Question[]) => void;
  importNewBank: (name: string, questions: Question[]) => void;
  commitReview: (input: ReviewInput) => void;
  updateMistake: (bankId: string, questionId: string, patch: { reasons?: string[]; note?: string }) => void;
  setThreshold: (threshold: MasteryThreshold) => void;
  importBackup: (payload: unknown, mode: "merge" | "replace") => string | null;
}

interface AtlasValue {
  ready: boolean;
  state: AppState | null;
  activeBank: Bank | null;
  now: number;
  storageError: string;
  actions: AtlasActions;
}

const AtlasContext = createContext<AtlasValue | null>(null);

export function useAtlas(): AtlasValue {
  const value = useContext(AtlasContext);
  if (!value) throw new Error("useAtlas must be used inside AtlasProvider");
  return value;
}

export function AtlasProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [now, setNow] = useState(0);
  const [storageError, setStorageError] = useState("");

  useEffect(() => {
    let cancel = false;
    loadState()
      .then((loaded) => {
        if (cancel) return;
        setState(loaded);
        setNow(Date.now());
      })
      .catch(() => {
        if (cancel) return;
        setState(createInitialState());
        setNow(Date.now());
        setStorageError("这台浏览器暂时读不出已保存的题库，先摊开了示例题。");
      });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (!state) return;
    saveState(state);
  }, [state]);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 60_000);
    const flush = () => {
      void flushState();
    };
    window.addEventListener("focus", tick);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", tick);
      window.removeEventListener("pagehide", flush);
    };
  }, []);

  const update = useCallback((recipe: (current: AppState) => AppState) => {
    setState((prev) => {
      if (!prev) return prev;
      const next = recipe(prev);
      if (next === prev) return prev;
      return { ...next, revision: prev.revision + 1 };
    });
  }, []);

  const actions = useMemo<AtlasActions>(
    () => ({
      setActiveBank: (bankId) => update((current) => setActiveBank(current, bankId)),
      createBank: (name, id) => update((current) => createBank(current, name, Date.now(), id)),
      renameBank: (bankId, name) => update((current) => renameBank(current, bankId, name, Date.now())),
      deleteBank: (bankId) => update((current) => deleteBank(current, bankId)),
      restoreSamples: () => update((current) => restoreMissingSamples(current, Date.now())),
      resetSample: (bankId) => update((current) => resetSampleBank(current, bankId, Date.now())),
      saveQuestion: (bankId, question) => update((current) => upsertQuestion(current, bankId, question, Date.now())),
      deleteQuestion: (bankId, questionId) => update((current) => deleteQuestion(current, bankId, questionId, Date.now())),
      importQuestions: (bankId, questions) => update((current) => importQuestions(current, bankId, questions, Date.now())),
      importNewBank: (name, questions) =>
        update((current) => {
          const stamp = Date.now();
          const id = `bank-${crypto.randomUUID()}`;
          return importQuestions(createBank(current, name, stamp, id), id, questions, stamp);
        }),
      commitReview: (input) => update((current) => commitReview(current, { ...input, now: Date.now() })),
      updateMistake: (bankId, questionId, patch) => update((current) => updateMistakeMeta(current, bankId, questionId, patch)),
      setThreshold: (threshold) => update((current) => setMasteryThreshold(current, threshold, Date.now())),
      importBackup: (payload, mode) => {
        const incoming = readBackup(payload);
        if (!incoming) return "这不是刷题图鉴的备份，或里面没有可用的题库。";
        update((current) => (mode === "replace" ? replaceState(incoming) : mergeBackup(current, incoming, Date.now())));
        return null;
      },
    }),
    [update],
  );

  const activeBank = state?.banks.find((bank) => bank.id === state.settings.activeBankId) ?? state?.banks[0] ?? null;

  const value = useMemo<AtlasValue>(
    () => ({
      ready: Boolean(state) && now > 0,
      state,
      activeBank,
      now,
      storageError,
      actions,
    }),
    [state, activeBank, now, storageError, actions],
  );

  return <AtlasContext.Provider value={value}>{children}</AtlasContext.Provider>;
}
