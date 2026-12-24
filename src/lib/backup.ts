import { sanitizeState } from "./state";
import { STATE_VERSION, type AppState } from "./types";

export const BACKUP_FORMAT = "shuati-atlas-backup";
const SYNC_PREFIX_PLAIN = "SHUATI-SYNC:";
const SYNC_PREFIX_GZIP = "SHUATI-SYNC-GZ:";

export function buildBackupObject(state: AppState) {
  return {
    format: BACKUP_FORMAT,
    version: STATE_VERSION,
    exportedAt: new Date().toISOString(),
    banks: state.banks,
    progress: state.progress,
    knowledgeDecks: state.knowledgeDecks,
    knowledgeProgress: state.knowledgeProgress,
    settings: {
      masteryThreshold: state.settings.masteryThreshold,
      activeBankId: state.settings.activeBankId,
      activeKnowledgeDeckId: state.settings.activeKnowledgeDeckId,
    },
    customReasonTags: state.customReasonTags,
  };
}

export function serializeBackup(state: AppState): string {
  return JSON.stringify(buildBackupObject(state), null, 2);
}

export function readBackup(raw: unknown): AppState | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as { format?: unknown };
  if (record.format !== BACKUP_FORMAT) return null;
  return sanitizeState(raw);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isSyncCode(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.startsWith(SYNC_PREFIX_GZIP) || trimmed.startsWith(SYNC_PREFIX_PLAIN);
}

export async function encodeSyncCode(state: AppState): Promise<string> {
  const json = JSON.stringify(buildBackupObject(state));
  const rawBytes = new TextEncoder().encode(json);
  if (typeof CompressionStream !== "undefined") {
    try {
      const stream = new Blob([rawBytes]).stream().pipeThrough(new CompressionStream("gzip"));
      const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
      return SYNC_PREFIX_GZIP + bytesToBase64(compressed);
    } catch {
      // Fallback to plain base64 below.
    }
  }
  return SYNC_PREFIX_PLAIN + bytesToBase64(rawBytes);
}

export async function decodeSyncCode(raw: string): Promise<unknown | null> {
  const trimmed = raw.trim();
  try {
    if (trimmed.startsWith(SYNC_PREFIX_GZIP)) {
      if (typeof DecompressionStream === "undefined") return null;
      const bytes = base64ToBytes(trimmed.slice(SYNC_PREFIX_GZIP.length));
      const stream = new Blob([bytes.buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream("gzip"));
      const jsonText = await new Response(stream).text();
      return JSON.parse(jsonText) as unknown;
    }
    if (trimmed.startsWith(SYNC_PREFIX_PLAIN)) {
      const bytes = base64ToBytes(trimmed.slice(SYNC_PREFIX_PLAIN.length));
      const jsonText = new TextDecoder().decode(bytes);
      return JSON.parse(jsonText) as unknown;
    }
  } catch {
    return null;
  }
  return null;
}
