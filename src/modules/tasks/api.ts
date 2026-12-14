import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export type TaskStatus = "todo" | "doing" | "done";
export type TaskPriority = "low" | "med" | "high";

export interface TaskItem {
  id: string;
  workspaceId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  tags: string[];
  position: number;
  createdAt: number;
  updatedAt: number;
}

export interface TodoSyncResult {
  filePath: string;
  count: number;
}

export async function listTasks(
  workspaceId?: string,
  scope: "workspace" | "all" = "workspace"
): Promise<TaskItem[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<TaskItem[]>("list_tasks", {
    workspaceId: workspaceId ?? null,
    scope,
  });
}

export async function createTask(input: {
  workspaceId: string;
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string;
  tags?: string[];
}): Promise<TaskItem> {
  return tauriInvoke<TaskItem>("create_task", { input });
}

export async function updateTask(input: {
  id: string;
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string;
  tags?: string[];
  position?: number;
}): Promise<TaskItem> {
  return tauriInvoke<TaskItem>("update_task", { input });
}

export async function deleteTask(id: string): Promise<void> {
  return tauriInvoke<void>("delete_task", { id });
}

export async function exportTasksToTodoMd(workspaceId: string): Promise<TodoSyncResult> {
  return tauriInvoke<TodoSyncResult>("export_tasks_to_todo_md", { workspaceId });
}

export async function importTasksFromTodoMd(workspaceId: string): Promise<TodoSyncResult> {
  return tauriInvoke<TodoSyncResult>("import_tasks_from_todo_md", { workspaceId });
}
