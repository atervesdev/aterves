import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckSquare,
  Download,
  Kanban,
  List,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { Button, Input, Modal, SegmentedButton, Textarea } from "../../core/ui";
import {
  createTask,
  deleteTask,
  exportTasksToTodoMd,
  importTasksFromTodoMd,
  listTasks,
  updateTask,
  type TaskItem,
  type TaskPriority,
  type TaskStatus,
} from "./api";

interface TasksPaneProps {
  t: Dictionary;
  workspaceId: string;
  workspaceName: string;
  onRefreshWorkspace?: () => Promise<void>;
  onTasksChanged?: () => void;
}

const COLUMNS: { id: TaskStatus; label: string; jp: string }[] = [
  { id: "todo", label: "To Do", jp: "未着手" },
  { id: "doing", label: "In Progress", jp: "進行中" },
  { id: "done", label: "Done", jp: "完了" },
];

const PRIORITY_COLOR: Record<TaskPriority, string> = {
  high: "var(--accent)",
  med: "var(--ink-secondary)",
  low: "var(--ink-faint)",
};

export function TasksPane({
  workspaceId,
  workspaceName,
  onRefreshWorkspace,
  onTasksChanged,
}: TasksPaneProps) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [scope, setScope] = useState<"workspace" | "all">("workspace");
  const [view, setView] = useState<"board" | "list">("board");
  const [priorityFilter, setPriorityFilter] = useState<"all" | TaskPriority>("all");
  const [search, setSearch] = useState("");
  const [quickTitle, setQuickTitle] = useState("");
  const [quickPriority, setQuickPriority] = useState<TaskPriority>("med");
  const [quickDue, setQuickDue] = useState("");
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<TaskItem | null>(null);

  const load = useCallback(async () => {
    const list = await listTasks(workspaceId, scope).catch(() => []);
    setTasks(list);
  }, [workspaceId, scope]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((item) => {
      if (priorityFilter !== "all" && item.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.tags.some((tg) => tg.toLowerCase().includes(q))
      );
    });
  }, [tasks, priorityFilter, search]);

  const handleQuickAdd = async (status: TaskStatus = "todo") => {
    const title = quickTitle.trim();
    if (!title) return;
    await createTask({
      workspaceId,
      title,
      status,
      priority: quickPriority,
      dueDate: quickDue,
    });
    setQuickTitle("");
    setQuickDue("");
    await load();
    onTasksChanged?.();
  };

  const handleMove = async (task: TaskItem, nextStatus: TaskStatus) => {
    await updateTask({ id: task.id, status: nextStatus });
    await load();
    onTasksChanged?.();
  };

  const handleDelete = async (id: string) => {
    await deleteTask(id);
    if (editing?.id === id) setEditing(null);
    await load();
    onTasksChanged?.();
  };

  const handleExportTodo = async () => {
    try {
      const res = await exportTasksToTodoMd(workspaceId);
      setSyncMessage(`Exported ${res.count} task(s) to TODO.md`);
      await onRefreshWorkspace?.();
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleImportTodo = async () => {
    try {
      const res = await importTasksFromTodoMd(workspaceId);
      setSyncMessage(`Imported ${res.count} new task(s) from TODO.md`);
      await load();
      onTasksChanged?.();
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const stats = useMemo(() => {
    const todo = tasks.filter((x) => x.status === "todo").length;
    const doing = tasks.filter((x) => x.status === "doing").length;
    const done = tasks.filter((x) => x.status === "done").length;
    return { todo, doing, done, total: tasks.length };
  }, [tasks]);

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Header */}
      <div
        className="h-[46px] shrink-0 px-4 border-b flex items-center justify-between gap-3 select-none"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <CheckSquare className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--accent)" }} />
          <span className="text-[12.5px] font-light" style={{ color: "var(--ink-primary)" }}>
            Tasks / Kanban
          </span>
          <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
            MOD.24 // 課題 · {stats.doing} doing · {stats.todo} todo · {stats.done} done
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            <SegmentedButton active={scope === "workspace"} onClick={() => setScope("workspace")}>
              {workspaceName || "Workspace"}
            </SegmentedButton>
            <SegmentedButton active={scope === "all"} onClick={() => setScope("all")}>
              All
            </SegmentedButton>
          </div>
          <div className="flex items-center gap-1">
            <SegmentedButton active={view === "board"} onClick={() => setView("board")}>
              <Kanban className="w-3 h-3 mr-1 inline" />
              Board
            </SegmentedButton>
            <SegmentedButton active={view === "list"} onClick={() => setView("list")}>
              <List className="w-3 h-3 mr-1 inline" />
              List
            </SegmentedButton>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void handleImportTodo()} title="Import from TODO.md">
            <Download className="w-3 h-3 mr-1" />
            <span>Import TODO.md</span>
          </Button>
          <Button variant="outline" size="sm" onClick={() => void handleExportTodo()} title="Write tasks to TODO.md">
            <Upload className="w-3 h-3 mr-1" />
            <span>Sync TODO.md</span>
          </Button>
        </div>
      </div>

      {/* Quick-Add & Filter Strip */}
      <div
        className="px-4 py-2.5 border-b flex flex-wrap items-center gap-2"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--rule)" }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleQuickAdd("todo");
          }}
          className="flex-1 min-w-[260px] flex items-center gap-2"
        >
          <Input
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder="Add a task and press Enter…"
            className="flex-1 h-7"
          />
          <select
            value={quickPriority}
            onChange={(e) => setQuickPriority(e.target.value as TaskPriority)}
            className="h-7 px-2 rounded-[2px] border bg-transparent font-mono-tech text-[10.5px] outline-none"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink-secondary)" }}
          >
            <option value="high" style={{ backgroundColor: "var(--bg-elevated)" }}>HIGH</option>
            <option value="med" style={{ backgroundColor: "var(--bg-elevated)" }}>MED</option>
            <option value="low" style={{ backgroundColor: "var(--bg-elevated)" }}>LOW</option>
          </select>
          <input
            type="date"
            value={quickDue}
            onChange={(e) => setQuickDue(e.target.value)}
            className="h-7 px-2 rounded-[2px] border bg-transparent font-mono-tech text-[10.5px] outline-none"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink-secondary)" }}
          />
          <Button type="submit" variant="accent" size="sm">
            <Plus className="w-3.5 h-3.5 mr-1" />
            <span>Add</span>
          </Button>
        </form>

        <div className="flex items-center gap-1.5">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter…"
            className="w-36 h-7"
          />
          {(["all", "high", "med", "low"] as const).map((p) => (
            <SegmentedButton
              key={p}
              active={priorityFilter === p}
              onClick={() => setPriorityFilter(p)}
            >
              {p.toUpperCase()}
            </SegmentedButton>
          ))}
        </div>

        {syncMessage && (
          <div className="w-full font-mono-tech text-[10.5px]" style={{ color: "var(--accent)" }}>
            {syncMessage}
          </div>
        )}
      </div>

      {/* Main Content */}
      {view === "board" ? (
        <div className="flex-1 grid grid-cols-3 gap-4 p-4 min-h-0 overflow-hidden">
          {COLUMNS.map((col, colIdx) => {
            const colItems = filtered.filter((t) => t.status === col.id);
            return (
              <div
                key={col.id}
                className="flex flex-col min-h-0 border rounded-[3px] overflow-hidden"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
              >
                <div
                  className="px-3 py-2.5 border-b flex items-center justify-between"
                  style={{ borderColor: "var(--rule)" }}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="text-[11px] uppercase tracking-[0.14em]"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {col.label}
                    </span>
                    <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
                      {col.jp}
                    </span>
                  </div>
                  <span
                    className="font-mono-tech text-[10px] px-1.5 py-0.5 rounded-[2px]"
                    style={{ backgroundColor: "var(--bg-active)", color: "var(--ink-muted)" }}
                  >
                    {colItems.length}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                  {colItems.map((task) => (
                    <div
                      key={task.id}
                      onClick={() => setEditing(task)}
                      className="p-3 rounded-[2px] border hover:border-[var(--rule-strong)] transition-colors cursor-pointer space-y-2"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--rule)",
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`text-[12.5px] font-light leading-snug ${
                            task.status === "done" ? "line-through opacity-60" : ""
                          }`}
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {task.title}
                        </span>
                        <span
                          className="font-mono-tech text-[9px] uppercase shrink-0"
                          style={{ color: PRIORITY_COLOR[task.priority] }}
                        >
                          {task.priority}
                        </span>
                      </div>

                      {task.description && (
                        <p
                          className="text-[11px] font-light line-clamp-2"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {task.description}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {task.dueDate && (
                            <span
                              className="inline-flex items-center gap-1 font-mono-tech text-[9.5px]"
                              style={{ color: "var(--ink-muted)" }}
                            >
                              <Calendar className="w-2.5 h-2.5" />
                              {task.dueDate}
                            </span>
                          )}
                          {task.tags.map((tg) => (
                            <span
                              key={tg}
                              className="font-mono-tech text-[9px] px-1 py-[1px] rounded-[2px]"
                              style={{ backgroundColor: "var(--bg-active)", color: "var(--ink-secondary)" }}
                            >
                              #{tg}
                            </span>
                          ))}
                        </div>

                        <div
                          className="flex items-center gap-0.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {colIdx > 0 && (
                            <button
                              type="button"
                              onClick={() => void handleMove(task, COLUMNS[colIdx - 1].id)}
                              className="w-5 h-5 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                              style={{ color: "var(--ink-muted)" }}
                              title={`Move to ${COLUMNS[colIdx - 1].label}`}
                            >
                              <ArrowLeft className="w-3 h-3" />
                            </button>
                          )}
                          {colIdx < COLUMNS.length - 1 && (
                            <button
                              type="button"
                              onClick={() => void handleMove(task, COLUMNS[colIdx + 1].id)}
                              className="w-5 h-5 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                              style={{ color: "var(--ink-muted)" }}
                              title={`Move to ${COLUMNS[colIdx + 1].label}`}
                            >
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDelete(task.id)}
                            className="w-5 h-5 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                            style={{ color: "var(--ink-faint)" }}
                            title="Delete task"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {colItems.length === 0 && (
                    <div
                      className="py-8 text-center font-mono-tech text-[10px]"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      EMPTY
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4">
          <div className="max-w-4xl mx-auto border rounded-[3px] divide-y" style={{ borderColor: "var(--rule)" }}>
            {filtered.map((task) => {
              const isDone = task.status === "done";
              return (
                <div
                  key={task.id}
                  onClick={() => setEditing(task)}
                  className="px-3.5 py-2.5 flex items-center gap-3 hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ borderColor: "var(--rule)" }}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleMove(task, isDone ? "todo" : "done");
                    }}
                    className="w-4 h-4 rounded-[2px] border flex items-center justify-center shrink-0 cursor-pointer"
                    style={{
                      borderColor: isDone ? "var(--accent)" : "var(--rule-strong)",
                      backgroundColor: isDone ? "var(--accent)" : "transparent",
                      color: "var(--accent-ink)",
                    }}
                  >
                    {isDone && <Check className="w-2.5 h-2.5 stroke-[2]" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div
                      className={`text-[12.5px] font-light truncate ${isDone ? "line-through opacity-55" : ""}`}
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {task.title}
                    </div>
                    {task.description && (
                      <div className="text-[11px] truncate" style={{ color: "var(--ink-muted)" }}>
                        {task.description}
                      </div>
                    )}
                  </div>
                  <span
                    className="font-mono-tech text-[9.5px] uppercase px-1.5 py-0.5 rounded-[2px]"
                    style={{ backgroundColor: "var(--bg-active)", color: "var(--ink-secondary)" }}
                  >
                    {task.status}
                  </span>
                  <span
                    className="font-mono-tech text-[9.5px] uppercase w-10 text-right"
                    style={{ color: PRIORITY_COLOR[task.priority] }}
                  >
                    {task.priority}
                  </span>
                  <span className="font-mono-tech text-[10px] w-24 text-right" style={{ color: "var(--ink-muted)" }}>
                    {task.dueDate || "—"}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(task.id);
                    }}
                    className="p-1 hover:bg-[var(--bg-hover)] rounded-[2px] cursor-pointer"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div className="py-12 text-center font-mono-tech text-[11px]" style={{ color: "var(--ink-muted)" }}>
                NO TASKS YET
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <TaskEditModal
          task={editing}
          onClose={() => setEditing(null)}
          onSave={async (patch) => {
            await updateTask({ id: editing.id, ...patch });
            setEditing(null);
            await load();
            onTasksChanged?.();
          }}
        />
      )}
    </div>
  );
}

function TaskEditModal({
  task,
  onClose,
  onSave,
}: {
  task: TaskItem;
  onClose: () => void;
  onSave: (patch: {
    title: string;
    description: string;
    status: TaskStatus;
    priority: TaskPriority;
    dueDate: string;
    tags: string[];
  }) => Promise<void>;
}) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [dueDate, setDueDate] = useState(task.dueDate);
  const [tagsRaw, setTagsRaw] = useState(task.tags.join(", "));

  return (
    <Modal title="Edit Task" subtitle="MOD.24 // 課題" size="md" onClose={onClose}>
      <div className="p-5 space-y-3.5">
        <div>
          <label className="block font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
            Title
          </label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <label className="block font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
            Notes
          </label>
          <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              className="w-full h-8 px-2 rounded-[2px] border bg-transparent text-[12px] outline-none"
              style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
            >
              <option value="todo" style={{ backgroundColor: "var(--bg-elevated)" }}>To Do</option>
              <option value="doing" style={{ backgroundColor: "var(--bg-elevated)" }}>In Progress</option>
              <option value="done" style={{ backgroundColor: "var(--bg-elevated)" }}>Done</option>
            </select>
          </div>
          <div>
            <label className="block font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
              Priority
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="w-full h-8 px-2 rounded-[2px] border bg-transparent text-[12px] outline-none"
              style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
            >
              <option value="high" style={{ backgroundColor: "var(--bg-elevated)" }}>High</option>
              <option value="med" style={{ backgroundColor: "var(--bg-elevated)" }}>Medium</option>
              <option value="low" style={{ backgroundColor: "var(--bg-elevated)" }}>Low</option>
            </select>
          </div>
          <div>
            <label className="block font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
              Due Date
            </label>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
        </div>
        <div>
          <label className="block font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
            Tags (comma separated)
          </label>
          <Input value={tagsRaw} onChange={(e) => setTagsRaw(e.target.value)} placeholder="ui, release, bug" />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() =>
              void onSave({
                title: title.trim() || task.title,
                description,
                status,
                priority,
                dueDate,
                tags: tagsRaw
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          >
            Save Changes
          </Button>
        </div>
      </div>
    </Modal>
  );
}
