import { useState } from "react";
import {
  Folder,
  FileCode2,
  Film,
  Music,
  Image as ImageIcon,
  FileText,
  Flame,
  RotateCcw,
} from "lucide-react";
import type { Dictionary, Locale } from "../../core/i18n";
import { getSubLabel } from "../../core/i18n";
import type { AshtrayItem, FileCategory } from "../../core/types";

interface AshtrayPaneProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  items: AshtrayItem[];
  onRetrieve: (id: string) => void;
  onBurn: (id: string) => void;
  onClearAll: () => void;
}

function CategoryIcon({ category }: { category: FileCategory }) {
  const cls = "w-3.5 h-3.5 stroke-[1.25] shrink-0";
  switch (category) {
    case "folder":
      return <Folder className={cls} />;
    case "code":
      return <FileCode2 className={cls} />;
    case "video":
      return <Film className={cls} />;
    case "audio":
      return <Music className={cls} />;
    case "image":
      return <ImageIcon className={cls} />;
    default:
      return <FileText className={cls} />;
  }
}

export function AshtrayPane({
  t,
  locale,
  bilingual,
  items,
  onRetrieve,
  onBurn,
  onClearAll,
}: AshtrayPaneProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmBurnId, setConfirmBurnId] = useState<string | null>(null);
  const subLabel = getSubLabel("ashtrayTitle", locale, bilingual);

  return (
    <section
      className="flex-1 flex flex-col min-w-0"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Bar (46px matching ExplorerPane) */}
      <div
        className="h-[46px] shrink-0 border-b px-5 flex items-center justify-between gap-4"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-baseline gap-2.5">
          <span
            className="text-[11px] tracking-[0.2em] font-normal uppercase"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.ashtrayTitle}
          </span>
          {subLabel && (
            <span
              className="text-[10px] font-extralight"
              style={{ color: "var(--ink-faint)" }}
            >
              {subLabel}
            </span>
          )}
          {items.length > 0 && (
            <span
              className="font-mono-tech text-[10px]"
              style={{ color: "var(--ink-muted)" }}
            >
              · {items.length}
            </span>
          )}
        </div>

        {items.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <button
                  onClick={() => setConfirmClear(false)}
                  className="h-7 px-2.5 rounded-[2px] text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {t.newFileCancel}
                </button>
                <button
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="h-7 px-3 rounded-[2px] flex items-center gap-1.5 text-[11px] font-normal transition-opacity hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  <Flame className="w-3 h-3 stroke-[1.5]" />
                  <span>{t.ashtrayConfirmBurn}</span>
                </button>
              </>
            ) : (
              <button
                onClick={() => setConfirmClear(true)}
                className="h-7 px-3 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
              >
                <Flame
                  className="w-3 h-3 stroke-[1.35]"
                  style={{ color: "var(--accent)" }}
                />
                <span>{t.ashtrayClear}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Content */}
      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-10 select-none">
          <svg
            viewBox="0 0 140 90"
            fill="none"
            className="w-[120px] h-[78px] mb-3"
            style={{ color: "var(--ink-primary)" }}
            aria-hidden="true"
          >
            <line
              x1="24"
              y1="68"
              x2="116"
              y2="68"
              stroke="currentColor"
              strokeWidth="0.75"
              opacity="0.2"
            />
            <path
              d="M70 58 C70 46, 62 42, 65 30 C68 20, 78 18, 74 10"
              stroke="currentColor"
              strokeWidth="0.9"
              strokeLinecap="round"
              opacity="0.22"
            />
            <circle cx="70" cy="60" r="1.6" fill="var(--accent)" opacity="0.55" />
          </svg>
          <p
            className="text-[12.5px] font-light tracking-[0.04em]"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.ashtrayEmpty}
          </p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-3 py-2.5">
          <div className="space-y-[1px]">
            {items.map((item) => {
              const burning = confirmBurnId === item.id;
              return (
                <div
                  key={item.id}
                  className="group flex items-center justify-between gap-4 px-3 h-[42px] rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors duration-100"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span style={{ color: "var(--ink-faint)" }}>
                      <CategoryIcon category={item.category} />
                    </span>
                    <div className="min-w-0">
                      <div
                        className="text-[13px] font-light truncate"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {item.name}
                      </div>
                      <div
                        className="font-mono-tech text-[10px] font-light truncate"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        /{item.originalRelPath} · {item.fileId}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="font-mono-tech text-[10.5px] font-light mr-2 hidden sm:inline"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {item.sizeLabel}
                    </span>

                    <button
                      onClick={() => onRetrieve(item.id)}
                      className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-active)] transition-colors cursor-pointer"
                      style={{ color: "var(--ink-secondary)" }}
                      title={t.ashtrayRetrieve}
                    >
                      <RotateCcw className="w-3 h-3 stroke-[1.35]" />
                      <span>{t.ashtrayRetrieve}</span>
                    </button>

                    {burning ? (
                      <button
                        onClick={() => {
                          onBurn(item.id);
                          setConfirmBurnId(null);
                        }}
                        onBlur={() => setConfirmBurnId(null)}
                        className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11px] font-normal cursor-pointer"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-ink)",
                        }}
                      >
                        <Flame className="w-3 h-3 stroke-[1.5]" />
                        <span>{t.ashtrayBurn}?</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => setConfirmBurnId(item.id)}
                        className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
                        style={{ color: "var(--accent)" }}
                        title={t.ashtrayBurn}
                      >
                        <Flame className="w-3 h-3 stroke-[1.35]" />
                        <span>{t.ashtrayBurn}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
