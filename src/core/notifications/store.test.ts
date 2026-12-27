import { beforeEach, describe, expect, test } from "bun:test";
import {
  clearNotificationLog,
  closeNotificationCenter,
  dismissAllToasts,
  dismissLiveJob,
  dismissToast,
  extractErrorInfo,
  formatNotificationsLogText,
  getNotificationsState,
  hydrateNotifications,
  inferCategoryFromModule,
  markAllNotificationsRead,
  markNotificationRead,
  notify,
  notifyError,
  notifyInfo,
  notifySuccess,
  notifyWarning,
  openNotificationCenter,
  pauseToastTimer,
  removeNotification,
  setDrawerFilterLevel,
  setNotificationWorkspaceContext,
  subscribeNotifications,
  toggleNotificationCenter,
  upsertLiveJob,
} from "./index";
import { mergeHydratedNotifications } from "./persistence";
import type { NotificationDto } from "./api";

beforeEach(() => {
  clearNotificationLog();
  dismissAllToasts();
  closeNotificationCenter();
  setDrawerFilterLevel("all");
  setNotificationWorkspaceContext("");
  for (const job of getNotificationsState().liveJobs) {
    dismissLiveJob(job.id);
  }
});

describe("notifications store — core lifecycle & counts", () => {
  test("notifies subscribers, tracks unread/error counts, and unsubscribes cleanly", () => {
    let calls = 0;
    const unsub = subscribeNotifications(() => {
      calls += 1;
    });

    setNotificationWorkspaceContext("ws-alpha");
    const info = notifyInfo("Sync complete", { message: "3 files indexed", persist: false });
    const err = notifyError("Upload failed", new Error("Network timeout\nstack line"), {
      persist: false,
    });
    notifyWarning("Low disk space", { persist: false });
    notifySuccess("Exported", { persist: false, toast: false });

    const snap = getNotificationsState();
    expect(calls).toBe(4);
    expect(snap.items).toHaveLength(4);
    expect(snap.toasts).toHaveLength(3); // Exported had toast: false
    expect(snap.unreadCount).toBe(4);
    expect(snap.unreadErrorCount).toBe(1);
    expect(snap.totalErrorCount).toBe(1);
    expect(info.workspaceId).toBe("ws-alpha");
    expect(err.message).toBe("Network timeout");
    expect(err.detail).toContain("Network timeout");

    // Mark single error read
    markNotificationRead(err.id);
    expect(getNotificationsState().unreadCount).toBe(3);
    expect(getNotificationsState().unreadErrorCount).toBe(0);
    expect(getNotificationsState().totalErrorCount).toBe(1);

    // Mark all read
    markAllNotificationsRead();
    expect(getNotificationsState().unreadCount).toBe(0);

    unsub();
    notifyInfo("After unsub", { persist: false });
    expect(calls).toBe(6); // +2 from markNotificationRead and markAllNotificationsRead, not +1 after unsub
  });

  test("deduplicates entries and toasts in-place via dedupeKey", () => {
    const first = notify({
      title: "Indexing 10%",
      dedupeKey: "index-job",
      persist: false,
      sticky: true,
    });
    const second = notify({
      title: "Indexing 80%",
      dedupeKey: "index-job",
      persist: false,
      sticky: true,
    });

    const snap = getNotificationsState();
    expect(second.id).toBe(first.id);
    expect(snap.items).toHaveLength(1);
    expect(snap.items[0].title).toBe("Indexing 80%");
    expect(snap.toasts).toHaveLength(1);
    expect(snap.toasts[0].title).toBe("Indexing 80%");
  });

  test("evicts oldest non-sticky toast when exceeding MAX_VISIBLE_TOASTS", () => {
    notifyInfo("Sticky Alert", { sticky: true, persist: false });
    notifyInfo("Toast 1", { persist: false });
    notifyInfo("Toast 2", { persist: false });
    notifyInfo("Toast 3", { persist: false });
    notifyInfo("Toast 4", { persist: false });

    const titles = getNotificationsState().toasts.map((t) => t.title);
    expect(titles).toHaveLength(4);
    expect(titles).toContain("Sticky Alert");
    expect(titles).not.toContain("Toast 1");
    expect(titles).toContain("Toast 4");
  });

  test("auto-dismisses timed toasts and supports pause/resume & manual dismiss", async () => {
    const entry = notifyInfo("Quick toast", { durationMs: 25, persist: false });
    const toastId = getNotificationsState().toasts[0].id;
    expect(toastId).toBe(`toast-${entry.id}`);

    // Pause keeps toast alive past initial duration
    pauseToastTimer(toastId, true);
    await new Promise((r) => setTimeout(r, 45));
    expect(getNotificationsState().toasts.some((t) => t.id === toastId)).toBe(true);

    // Manual dismiss removes toast immediately
    dismissToast(toastId);
    expect(getNotificationsState().toasts.some((t) => t.id === toastId)).toBe(false);

    // Fast unpaused toast auto-dismisses
    notifyInfo("Ephemeral", { durationMs: 20, persist: false });
    expect(getNotificationsState().toasts).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 50));
    expect(getNotificationsState().toasts).toHaveLength(0);
  });

  test("supports drawer state, filtered clearing, and removing entries with matching toast", () => {
    const e1 = notifyInfo("Info 1", { persist: false });
    notifyError("Err 1", "boom", { persist: false });

    openNotificationCenter("error");
    expect(getNotificationsState().drawerOpen).toBe(true);
    expect(getNotificationsState().drawerFilterLevel).toBe("error");

    // Notifications created while drawer is open start marked as read
    const e3 = notifyInfo("While open", { persist: false });
    expect(e3.read).toBe(true);

    // Clear only read items removes e3, keeps unread e1 and Err 1
    clearNotificationLog({ onlyRead: true });
    expect(getNotificationsState().items.map((i) => i.title)).toEqual(["Err 1", "Info 1"]);

    // Clear only errors removes Err 1
    clearNotificationLog({ level: "error" });
    expect(getNotificationsState().items.map((i) => i.id)).toEqual([e1.id]);

    // Removing e1 also dismisses its matching active toast
    expect(getNotificationsState().toasts.some((t) => t.notificationId === e1.id)).toBe(true);
    removeNotification(e1.id);
    expect(getNotificationsState().items).toHaveLength(0);
    expect(getNotificationsState().toasts.some((t) => t.notificationId === e1.id)).toBe(false);

    toggleNotificationCenter();
    expect(getNotificationsState().drawerOpen).toBe(false);
  });
});

describe("notifications store — live jobs, hydration & helpers", () => {
  test("tracks live job progress and emits single completion notification on done/error", () => {
    const jobId = `job-test-${Date.now()}`;
    upsertLiveJob({
      id: jobId,
      moduleId: "ffmpeg-transcode",
      label: "Transcoding MP4",
      targetFile: "clip.mov",
      progress: 142.4,
      status: "running",
    });

    expect(getNotificationsState().liveJobs).toHaveLength(1);
    expect(getNotificationsState().liveJobs[0].progress).toBe(100);
    expect(getNotificationsState().liveJobs[0].category).toBe("media");
    expect(getNotificationsState().liveJobs[0].source).toBe("Media Studio");

    // Finishing removes live job and logs a single success notification
    upsertLiveJob({
      id: jobId,
      moduleId: "ffmpeg-transcode",
      label: "Transcoding MP4",
      targetFile: "clip.mov",
      progress: 100,
      status: "done",
      detail: "4.2 MB",
    });
    // Duplicate finalize is ignored
    upsertLiveJob({
      id: jobId,
      moduleId: "ffmpeg-transcode",
      label: "Transcoding MP4",
      targetFile: "clip.mov",
      progress: 100,
      status: "done",
    });

    const snap = getNotificationsState();
    expect(snap.liveJobs).toHaveLength(0);
    expect(snap.items).toHaveLength(1);
    expect(snap.items[0].level).toBe("success");
    expect(snap.items[0].message).toBe("clip.mov · 4.2 MB");
  });

  test("extracts error info, infers module categories, formats logs, and merges hydrated rows", async () => {
    expect(extractErrorInfo(null)).toEqual({ summary: "Unknown error", detail: "" });
    expect(extractErrorInfo("line1\nline2")).toEqual({
      summary: "line1",
      detail: "line1\nline2",
    });
    expect(extractErrorInfo({ code: 500 }).summary).toContain('"code": 500');

    expect(inferCategoryFromModule("vault-encrypt")).toEqual({
      category: "vault",
      source: "PLG.31 Vault",
    });
    expect(inferCategoryFromModule("custom-mod", "yt-dlp.exe")).toEqual({
      category: "downloads",
      source: "YouTube",
    });

    const inSession = [
      notifyInfo("Runtime event", { id: "id-runtime", persist: false }),
    ];
    const persisted: NotificationDto[] = [
      {
        id: "id-db",
        level: "error",
        category: "system",
        source: "DB",
        title: "Persisted error",
        message: "Disk full",
        detail: "ENOSPC",
        workspaceId: "",
        read: true,
        createdAt: 1700000000000,
      },
    ];
    const merged = mergeHydratedNotifications(inSession, persisted);
    expect(merged.map((m) => m.id)).toEqual(["id-runtime", "id-db"]);

    const formattedErrors = formatNotificationsLogText(merged, true);
    expect(formattedErrors).toContain("[ERROR] [DB] Persisted error");
    expect(formattedErrors).not.toContain("Runtime event");

    await hydrateNotifications();
    expect(getNotificationsState().hydrated).toBe(true);
  });
});
