import { extractErrorInfo } from "./helpers";
import { notifyError } from "./store";

let globalListenersInstalled = false;
let lastGlobalErrorSig = "";
let lastGlobalErrorAt = 0;

export function installGlobalErrorListeners(): void {
  if (globalListenersInstalled || typeof window === "undefined") return;
  globalListenersInstalled = true;

  const logOnce = (title: string, err: unknown) => {
    const info = extractErrorInfo(err);
    const sig = `${title}:${info.summary}`;
    const now = Date.now();
    if (sig === lastGlobalErrorSig && now - lastGlobalErrorAt < 2500) {
      return;
    }
    lastGlobalErrorSig = sig;
    lastGlobalErrorAt = now;
    notifyError(title, err, {
      category: "system",
      source: "Runtime",
    });
  };

  window.addEventListener("error", (event) => {
    // Ignore benign ResizeObserver loop notifications
    if (
      typeof event.message === "string" &&
      event.message.includes("ResizeObserver loop")
    ) {
      return;
    }
    logOnce("Unhandled runtime error", event.error ?? event.message);
  });

  window.addEventListener("unhandledrejection", (event) => {
    logOnce("Unhandled async error", event.reason);
  });
}
