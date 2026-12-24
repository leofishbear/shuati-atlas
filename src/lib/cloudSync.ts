import { buildBackupObject } from "./backup";
import type { AppState } from "./types";

const CONFIG_KEY = "shuati_atlas_cloud_sync_v1";

export interface CloudSyncConfig {
  syncKey: string;
  enabled: boolean;
  lastSyncedAt: number;
}

export function loadCloudConfig(): CloudSyncConfig {
  if (typeof window === "undefined") {
    return { syncKey: "", enabled: false, lastSyncedAt: 0 };
  }
  try {
    const raw = window.localStorage.getItem(CONFIG_KEY);
    if (!raw) return { syncKey: "", enabled: false, lastSyncedAt: 0 };
    const parsed = JSON.parse(raw) as Partial<CloudSyncConfig>;
    return {
      syncKey: typeof parsed.syncKey === "string" ? parsed.syncKey : "",
      enabled: Boolean(parsed.enabled && typeof parsed.syncKey === "string" && parsed.syncKey.trim().length >= 4),
      lastSyncedAt: typeof parsed.lastSyncedAt === "number" ? parsed.lastSyncedAt : 0,
    };
  } catch {
    return { syncKey: "", enabled: false, lastSyncedAt: 0 };
  }
}

export function saveCloudConfig(config: CloudSyncConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota / private mode errors.
  }
}

export function clearCloudConfig(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(CONFIG_KEY);
  } catch {
    // Ignore.
  }
}

export interface PullResult {
  ok: boolean;
  exists?: boolean;
  updatedAt?: number;
  payload?: unknown;
  unconfigured?: boolean;
  message?: string;
}

export interface PushResult {
  ok: boolean;
  updatedAt?: number;
  unconfigured?: boolean;
  message?: string;
}

export async function pullCloudBackup(syncKey: string): Promise<PullResult> {
  try {
    const res = await fetch("/api/sync", {
      method: "GET",
      headers: { "X-Sync-Key": syncKey.trim() },
      cache: "no-store",
    });
    const contentType = res.headers.get("content-type") ?? "";
    const isJson = contentType.includes("application/json");
    const data = isJson ? ((await res.json()) as Record<string, unknown>) : null;

    if (!res.ok) {
      const code = typeof data?.error === "string" ? data.error : "";
      const unconfigured = res.status === 404 || res.status === 503 || code === "KV_NOT_BOUND";
      const message =
        typeof data?.message === "string"
          ? data.message
          : unconfigured
            ? "云端接口尚未就绪（请在 Cloudflare Pages 绑定 SHUATI_SYNC_KV）。"
            : `同步失败（HTTP ${res.status}）`;
      return { ok: false, unconfigured, message };
    }

    return {
      ok: true,
      exists: Boolean(data?.exists),
      updatedAt: typeof data?.updatedAt === "number" ? data.updatedAt : 0,
      payload: data?.payload ?? null,
    };
  } catch {
    return { ok: false, message: "网络连接失败，稍后会自动重试。" };
  }
}

export async function pushCloudBackup(syncKey: string, state: AppState): Promise<PushResult> {
  try {
    const res = await fetch("/api/sync", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-Sync-Key": syncKey.trim(),
      },
      body: JSON.stringify({
        payload: buildBackupObject(state),
        updatedAt: Date.now(),
      }),
    });
    const contentType = res.headers.get("content-type") ?? "";
    const isJson = contentType.includes("application/json");
    const data = isJson ? ((await res.json()) as Record<string, unknown>) : null;

    if (!res.ok) {
      const code = typeof data?.error === "string" ? data.error : "";
      const unconfigured = res.status === 404 || res.status === 503 || code === "KV_NOT_BOUND";
      const message =
        typeof data?.message === "string"
          ? data.message
          : unconfigured
            ? "云端接口尚未就绪（请在 Cloudflare Pages 绑定 SHUATI_SYNC_KV）。"
            : `上传失败（HTTP ${res.status}）`;
      return { ok: false, unconfigured, message };
    }

    return {
      ok: true,
      updatedAt: typeof data?.updatedAt === "number" ? data.updatedAt : Date.now(),
    };
  } catch {
    return { ok: false, message: "网络连接失败，稍后会自动重试。" };
  }
}
