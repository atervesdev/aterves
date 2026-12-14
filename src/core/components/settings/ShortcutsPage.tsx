const SHORTCUTS = [
  { keys: "Ctrl + K", action: "Open Command Palette (commands, folders, workspaces, files)" },
  { keys: "Ctrl + Shift + F", action: "Open Unified Global Search (Files, PDFs, Notes, Tasks, Bookmarks, Moodboard, YouTube, Ledger)" },
  { keys: "Ctrl + V", action: "Smart Clipboard (paste files, text, image, URL, or YouTube)" },
  { keys: "Ctrl + Shift + V", action: "Open searchable Clipboard History modal (recent text, code, URLs, images)" },
  { keys: "Ctrl + \\", action: "Toggle Split-Pane Tabs (pin a second tab side-by-side)" },
  { keys: "Alt + U", action: "Open Dev & Creator Utility Belt (JSON/YAML, Regex, Base64/JWT, UUIDv7, Timestamps)" },
  { keys: "Ctrl + N", action: "Create new file in current folder" },
  { keys: "Ctrl + Shift + N", action: "Create new folder in current folder" },
  { keys: "Ctrl + A", action: "Select all items in current folder" },
  { keys: "Ctrl + C / X", action: "Copy or cut selected items" },
  { keys: "Ctrl + Shift + C", action: "Copy path of selected items or current folder" },
  { keys: "Ctrl + Shift + R", action: "Batch Rename selected items (or folder items)" },
  { keys: "Alt + N", action: "Open Quick Note modal" },
  { keys: "Alt + Shift + N", action: "Toggle Notifications & Error Log drawer" },
  { keys: "Alt + C", action: "Toggle Floating Quick Calculator" },
  { keys: "Alt + Shift + C", action: "Open full Calculator & Math Scratchpad tab" },
  { keys: "Alt + P", action: "Toggle Floating Focus Timer (Pomodoro & Stopwatch)" },
  { keys: "Alt + Shift + P", action: "Open full Focus Studio & Session Log tab" },
  { keys: "Alt + E", action: "Open Expense Ledger (Multi-Currency Studio & Personal Tracker)" },
  { keys: "Ctrl + Shift + A", action: "Open AI Chat tab" },
  { keys: "Ctrl + Shift + L", action: "Lock E2EE Vault immediately (wipes in-memory key)" },
  { keys: "Alt + R", action: "Reveal selected item or current folder in Explorer" },
  { keys: "Alt + T", action: "Open selected item or current folder in Terminal" },
  { keys: "Enter", action: "Open selected folder or inline editor" },
  { keys: "Backspace", action: "Navigate up to parent folder" },
  { keys: "F2", action: "Rename selected item (opens Batch Rename when 2+ items selected)" },
  { keys: "Delete", action: "Flick selected item to Ashtray (soft delete)" },
  { keys: "Ctrl + Drag", action: "Copy item into target folder instead of moving" },
  { keys: "Ctrl + T", action: "Open a new Explorer tab" },
  { keys: "Ctrl + W", action: "Close active tab" },
  { keys: "Ctrl + Tab / Ctrl + Shift + Tab", action: "Switch to next or previous tab" },
  { keys: "Ctrl + 1–9", action: "Jump directly to tab by position" },
  { keys: "Esc", action: "Close palette, modal, exit editor, or return to workspace" },
];

export function ShortcutsPage() {
  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div
          className="text-[10px] tracking-[0.18em] uppercase"
          style={{ color: "var(--ink-muted)" }}
        >
          KEYBOARD & GESTURES
        </div>

        <div
          className="border rounded-[2px] divide-y"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          {SHORTCUTS.map((row) => (
            <div
              key={row.keys}
              className="px-4 py-2.5 flex items-center justify-between gap-4"
              style={{ borderColor: "var(--rule)" }}
            >
              <span
                className="text-[12.5px] font-light"
                style={{ color: "var(--ink-primary)" }}
              >
                {row.action}
              </span>
              <kbd
                className="font-mono-tech text-[10.5px] px-2 py-0.5 rounded-[2px] border shrink-0"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-secondary)",
                }}
              >
                {row.keys}
              </kbd>
            </div>
          ))}
        </div>
      </section>

      <section
        className="pt-6 border-t space-y-2"
        style={{ borderColor: "var(--rule)" }}
      >
        <div
          className="text-[10px] tracking-[0.18em] uppercase"
          style={{ color: "var(--ink-muted)" }}
        >
          COLOPHON
        </div>
        <div className="text-[13px] font-light" style={{ color: "var(--ink-primary)" }}>
          Atelier <span className="font-mono-tech text-[11px]" style={{ color: "var(--ink-muted)" }}>v0.1.0</span>
        </div>
        <p className="text-[11.5px] font-light leading-relaxed" style={{ color: "var(--ink-muted)" }}>
          Small Core, Tiny Modules — Tauri v2 + React + local SQLite ledger. Zero hidden files written into your watched directories.
        </p>
      </section>
    </div>
  );
}
