import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export type FocusMode = "focus" | "deep" | "short" | "long" | "stopwatch";

export interface FocusSession {
  id: string;
  workspaceId: string;
  mode: FocusMode | string;
  label: string;
  durationSec: number;
  completedSec: number;
  completed: boolean;
  startedAt: number;
  endedAt: number;
}

export interface RecordFocusSessionInput {
  workspaceId?: string;
  mode: string;
  label: string;
  durationSec: number;
  completedSec: number;
  completed: boolean;
  startedAt?: number;
  endedAt?: number;
}

const LS_KEY = "atelier:focus:sessions:v1";

function loadLocalSessions(): FocusSession[] {
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    return raw ? (JSON.parse(raw) as FocusSession[]) : [];
  } catch {
    return [];
  }
}

function saveLocalSessions(items: FocusSession[]): void {
  try {
    window.localStorage.setItem(LS_KEY, JSON.stringify(items.slice(0, 200)));
  } catch {
    // ignore
  }
}

export async function listFocusSessions(
  workspaceId?: string,
  limit = 200
): Promise<FocusSession[]> {
  if (!isTauriRuntime()) {
    const all = loadLocalSessions();
    return workspaceId ? all.filter((s) => s.workspaceId === workspaceId) : all;
  }
  return tauriInvoke<FocusSession[]>("list_focus_sessions", {
    workspaceId: workspaceId || null,
    limit,
  });
}

export async function recordFocusSession(
  input: RecordFocusSessionInput
): Promise<FocusSession> {
  if (!isTauriRuntime()) {
    const now = Math.floor(Date.now() / 1000);
    const created: FocusSession = {
      id: `focus-${Date.now().toString(36)}`,
      workspaceId: input.workspaceId ?? "",
      mode: input.mode,
      label: input.label,
      durationSec: input.durationSec,
      completedSec: input.completedSec,
      completed: input.completed,
      startedAt: input.startedAt ?? now - input.completedSec,
      endedAt: input.endedAt ?? now,
    };
    saveLocalSessions([created, ...loadLocalSessions()]);
    return created;
  }
  return tauriInvoke<FocusSession>("record_focus_session", { input });
}

export async function deleteFocusSession(id: string): Promise<void> {
  if (!isTauriRuntime()) {
    saveLocalSessions(loadLocalSessions().filter((s) => s.id !== id));
    return;
  }
  await tauriInvoke<void>("delete_focus_session", { id });
}
