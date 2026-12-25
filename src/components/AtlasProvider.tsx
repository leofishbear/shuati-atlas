"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { readBackup } from "@/lib/backup";
import {
  clearCloudConfig,
  loadCloudConfig,
  pullCloudBackup,
  pushCloudBackup,
  saveCloudConfig,
} from "@/lib/cloudSync";
import {
  commitReview,
  createBank,
  createInitialState,
  createKnowledgeDeck,
  deleteBank,
  deleteKnowledgeDeck,
  deleteKnowledgeItem,
  deleteQuestion,
  importKnowledgeItems,
  importQuestions,
  mergeBackup,
  mergeCloudState,
  renameBank,
  renameKnowledgeDeck,
  replaceState,
  reviewKnowledgeItem,
  setActiveBank,
  setActiveKnowledgeDeck,
  setMasteryThreshold,
  toggleKnowledgeStar,
  toggleStar,
  updateKnowledgeNote,
  updateMistakeMeta,
  upsertKnowledgeItem,
  upsertQuestion,
  type ReviewCommit,
} from "@/lib/state";
import { flushState, loadState, saveState } from "@/lib/storage";
import type { AppState, Bank, KnowledgeDeck, KnowledgeGrade, KnowledgePoint, MasteryThreshold, Question } from "@/lib/types";

interface ReviewInput extends Omit<ReviewCommit, "now"> {}

export interface CloudSyncState {
  enabled: boolean;
  syncKey: string;
  status: "idle" | "syncing" | "synced" | "error" | "unconfigured";
  message: string;
  lastSyncedAt: number;
}

interface AtlasActions {
  setActiveBank: (bankId: string) => void;
  createBank: (name: string, id?: string) => void;
  renameBank: (bankId: string, name: string) => void;
  deleteBank: (bankId: string) => void;
  saveQuestion: (bankId: string, question: Question) => void;
  deleteQuestion: (bankId: string, questionId: string) => void;
  importQuestions: (bankId: string, questions: Question[]) => void;
  importNewBank: (name: string, questions: Question[]) => void;
  commitReview: (input: ReviewInput) => void;
  updateMistake: (bankId: string, questionId: string, patch: { reasons?: string[]; note?: string }) => void;
  toggleStar: (bankId: string, questionId: string) => void;
  setThreshold: (threshold: MasteryThreshold) => void;
  importBackup: (payload: unknown, mode: "merge" | "replace") => string | null;
  enableCloudSync: (syncKey: string) => Promise<void>;
  syncCloudNow: (mode?: "smart" | "push" | "pull") => Promise<void>;
  disconnectCloudSync: () => void;
  setActiveKnowledgeDeck: (deckId: string) => void;
  createKnowledgeDeck: (name: string) => void;
  renameKnowledgeDeck: (deckId: string, name: string) => void;
  deleteKnowledgeDeck: (deckId: string) => void;
  importKnowledgeItems: (deckId: string, items: KnowledgePoint[]) => void;
  importNewKnowledgeDeck: (name: string, items: KnowledgePoint[]) => void;
  saveKnowledgeItem: (deckId: string, item: KnowledgePoint) => void;
  deleteKnowledgeItem: (deckId: string, itemId: string) => void;
  reviewKnowledgeItem: (deckId: string, itemId: string, grade: KnowledgeGrade) => void;
  toggleKnowledgeStar: (deckId: string, itemId: string) => void;
  updateKnowledgeNote: (deckId: string, itemId: string, note: string) => void;
}

interface AtlasValue {
  ready: boolean;
  state: AppState | null;
  activeBank: Bank | null;
  activeKnowledgeDeck: KnowledgeDeck | null;
  now: number;
  storageError: string;
  cloudSync: CloudSyncState;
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
  const [cloudSync, setCloudSync] = useState<CloudSyncState>({
    enabled: false,
    syncKey: "",
    status: "idle",
    message: "",
    lastSyncedAt: 0,
  });

  const stateRef = useRef<AppState | null>(null);
  stateRef.current = state;

  const cloudRef = useRef<CloudSyncState>(cloudSync);
  cloudRef.current = cloudSync;

  const lastPulledAtRef = useRef(0);
  const lastUploadedRevRef = useRef<number | null>(null);
  const suppressNextAutoPushRef = useRef(false);
  const syncingRef = useRef(false);

  const runCloudSync = useCallback(async (syncKey: string, mode: "smart" | "push" | "pull" = "smart") => {
    const trimmed = syncKey.trim();
    const current = stateRef.current;
    if (!current || trimmed.length < 4 || syncingRef.current) return;

    syncingRef.current = true;
    setCloudSync((prev) => ({ ...prev, enabled: true, syncKey: trimmed, status: "syncing", message: "正在与云端同步…" }));

    try {
      let workingState = current;

      if (mode === "smart" || mode === "pull") {
        const pulled = await pullCloudBackup(trimmed);
        if (!pulled.ok) {
          setCloudSync((prev) => ({
            ...prev,
            status: pulled.unconfigured ? "unconfigured" : "error",
            message: pulled.message ?? "拉取云端数据失败。",
          }));
          return;
        }
        lastPulledAtRef.current = Date.now();

        if (pulled.exists && pulled.payload) {
          const remoteState = readBackup(pulled.payload);
          if (remoteState) {
            const nextState =
              mode === "pull"
                ? { ...replaceState(remoteState), revision: workingState.revision + 1 }
                : { ...mergeCloudState(workingState, remoteState, Date.now()), revision: workingState.revision + 1 };
            workingState = nextState;
            suppressNextAutoPushRef.current = true;
            setState(nextState);
            stateRef.current = nextState;
          }
        }
      }

      if (mode === "smart" || mode === "push") {
        const pushed = await pushCloudBackup(trimmed, workingState);
        if (!pushed.ok) {
          setCloudSync((prev) => ({
            ...prev,
            status: pushed.unconfigured ? "unconfigured" : "error",
            message: pushed.message ?? "上传云端数据失败。",
          }));
          return;
        }
        const stamp = pushed.updatedAt ?? Date.now();
        lastUploadedRevRef.current = workingState.revision;
        saveCloudConfig({ syncKey: trimmed, enabled: true, lastSyncedAt: stamp });
        setCloudSync({
          enabled: true,
          syncKey: trimmed,
          status: "synced",
          message: mode === "push" ? "已上传当前数据覆盖云端。" : "已与云端双向同步。",
          lastSyncedAt: stamp,
        });
      } else {
        const stamp = Date.now();
        lastUploadedRevRef.current = workingState.revision;
        saveCloudConfig({ syncKey: trimmed, enabled: true, lastSyncedAt: stamp });
        setCloudSync({
          enabled: true,
          syncKey: trimmed,
          status: "synced",
          message: "已从云端拉取最新进度。",
          lastSyncedAt: stamp,
        });
      }
    } finally {
      syncingRef.current = false;
    }
  }, []);

  useEffect(() => {
    let cancel = false;
    const savedCloud = loadCloudConfig();
    if (savedCloud.enabled && savedCloud.syncKey) {
      setCloudSync({
        enabled: true,
        syncKey: savedCloud.syncKey,
        status: "idle",
        message: "",
        lastSyncedAt: savedCloud.lastSyncedAt,
      });
    }

    loadState()
      .then((loaded) => {
        if (cancel) return;
        lastUploadedRevRef.current = loaded.revision;
        setState(loaded);
        stateRef.current = loaded;
        setNow(Date.now());
        if (savedCloud.enabled && savedCloud.syncKey) {
          void runCloudSync(savedCloud.syncKey, "smart");
        }
      })
      .catch(() => {
        if (cancel) return;
        const fallback = createInitialState();
        lastUploadedRevRef.current = fallback.revision;
        setState(fallback);
        stateRef.current = fallback;
        setNow(Date.now());
        setStorageError("这台浏览器暂时读不出已保存的题库。");
      });
    return () => {
      cancel = true;
    };
  }, [runCloudSync]);

  useEffect(() => {
    if (!state) return;
    saveState(state);

    if (suppressNextAutoPushRef.current) {
      suppressNextAutoPushRef.current = false;
      return;
    }

    const cfg = cloudRef.current;
    if (!cfg.enabled || !cfg.syncKey || cfg.status === "unconfigured") return;
    if (lastUploadedRevRef.current === state.revision) return;

    const timer = window.setTimeout(() => {
      void runCloudSync(cfg.syncKey, "push");
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [state, runCloudSync]);

  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      const cfg = cloudRef.current;
      if (cfg.enabled && cfg.syncKey && cfg.status !== "unconfigured" && Date.now() - lastPulledAtRef.current > 15_000) {
        void runCloudSync(cfg.syncKey, "smart");
      }
    };
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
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
  }, [runCloudSync]);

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
      toggleStar: (bankId, questionId) => update((current) => toggleStar(current, bankId, questionId)),
      setThreshold: (threshold) => update((current) => setMasteryThreshold(current, threshold, Date.now())),
      importBackup: (payload, mode) => {
        const incoming = readBackup(payload);
        if (!incoming) return "这不是刷题图鉴的备份，或里面没有可用的题库。";
        update((current) => (mode === "replace" ? replaceState(incoming) : mergeBackup(current, incoming, Date.now())));
        return null;
      },
      enableCloudSync: async (syncKey) => {
        const trimmed = syncKey.trim();
        if (trimmed.length < 4) {
          setCloudSync((prev) => ({ ...prev, status: "error", message: "同步口令至少需要 4 个字符。" }));
          return;
        }
        saveCloudConfig({ syncKey: trimmed, enabled: true, lastSyncedAt: 0 });
        await runCloudSync(trimmed, "smart");
      },
      syncCloudNow: async (mode = "smart") => {
        const key = cloudRef.current.syncKey;
        if (!key) return;
        await runCloudSync(key, mode);
      },
      disconnectCloudSync: () => {
        clearCloudConfig();
        setCloudSync({
          enabled: false,
          syncKey: "",
          status: "idle",
          message: "已关闭自动云同步（本地数据不受影响）。",
          lastSyncedAt: 0,
        });
      },
      setActiveKnowledgeDeck: (deckId) => update((current) => setActiveKnowledgeDeck(current, deckId)),
      createKnowledgeDeck: (name) => update((current) => createKnowledgeDeck(current, name, Date.now())),
      renameKnowledgeDeck: (deckId, name) => update((current) => renameKnowledgeDeck(current, deckId, name, Date.now())),
      deleteKnowledgeDeck: (deckId) => update((current) => deleteKnowledgeDeck(current, deckId)),
      importKnowledgeItems: (deckId, items) => update((current) => importKnowledgeItems(current, deckId, items, Date.now())),
      importNewKnowledgeDeck: (name, items) =>
        update((current) => {
          const stamp = Date.now();
          const id = `kdeck-${crypto.randomUUID()}`;
          return importKnowledgeItems(createKnowledgeDeck(current, name, stamp, id), id, items, stamp);
        }),
      saveKnowledgeItem: (deckId, item) => update((current) => upsertKnowledgeItem(current, deckId, item, Date.now())),
      deleteKnowledgeItem: (deckId, itemId) => update((current) => deleteKnowledgeItem(current, deckId, itemId, Date.now())),
      reviewKnowledgeItem: (deckId, itemId, grade) =>
        update((current) => reviewKnowledgeItem(current, deckId, itemId, grade, Date.now())),
      toggleKnowledgeStar: (deckId, itemId) => update((current) => toggleKnowledgeStar(current, deckId, itemId)),
      updateKnowledgeNote: (deckId, itemId, note) => update((current) => updateKnowledgeNote(current, deckId, itemId, note)),
    }),
    [update, runCloudSync],
  );

  const activeBank = state?.banks.find((bank) => bank.id === state.settings.activeBankId) ?? state?.banks[0] ?? null;
  const activeKnowledgeDeck =
    state?.knowledgeDecks.find((deck) => deck.id === state.settings.activeKnowledgeDeckId) ??
    state?.knowledgeDecks[0] ??
    null;

  const value = useMemo<AtlasValue>(
    () => ({
      ready: Boolean(state) && now > 0,
      state,
      activeBank,
      activeKnowledgeDeck,
      now,
      storageError,
      cloudSync,
      actions,
    }),
    [state, activeBank, activeKnowledgeDeck, now, storageError, cloudSync, actions],
  );

  return <AtlasContext.Provider value={value}>{children}</AtlasContext.Provider>;
}
