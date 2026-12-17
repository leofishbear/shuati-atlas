import { sanitizeState } from "./state";
import { STATE_VERSION, type AppState } from "./types";

export const BACKUP_FORMAT = "shuati-atlas-backup";

export function serializeBackup(state: AppState): string {
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      version: STATE_VERSION,
      exportedAt: new Date().toISOString(),
      banks: state.banks,
      progress: state.progress,
      settings: { masteryThreshold: state.settings.masteryThreshold, activeBankId: state.settings.activeBankId },
      customReasonTags: state.customReasonTags,
    },
    null,
    2,
  );
}

export function readBackup(raw: unknown): AppState | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as { format?: unknown };
  if (record.format !== BACKUP_FORMAT) return null;
  return sanitizeState(raw);
}
