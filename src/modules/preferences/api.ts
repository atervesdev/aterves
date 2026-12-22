import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export async function loadPreferences(): Promise<Record<string, string>> {
  if (!isTauriRuntime()) return {};
  return tauriInvoke<Record<string, string>>("get_preferences");
}

export async function savePreference(key: string, value: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("set_preference", { key, value });
}

export async function deletePreference(key: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("delete_preference", { key });
}
