import { ShieldOff } from "lucide-react";
import type { ImageExifInfo } from "../../api";

interface ExifTabProps {
  exif: ImageExifInfo | null;
  exifLoading: boolean;
  onStripOnly: () => void;
}

export function ExifTab({ exif, exifLoading, onStripOnly }: ExifTabProps) {
  return (
    <>
      <div className="flex items-center justify-between">
        <span className="text-[9.5px] tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
          EXIF &amp; METADATA
        </span>
        <span className="font-mono-tech text-[10px]" style={{ color: "var(--ink-faint)" }}>
          {exif?.tags.length ?? 0} tags
        </span>
      </div>

      {exifLoading ? (
        <p className="font-mono-tech text-[11px]" style={{ color: "var(--ink-faint)" }}>
          Probing...
        </p>
      ) : exif ? (
        <>
          <div
            className="grid grid-cols-2 gap-y-2.5 gap-x-3 pb-4 border-b font-mono-tech text-[10.5px]"
            style={{ borderColor: "var(--rule)" }}
          >
            <div>
              <div className="text-[9px]" style={{ color: "var(--ink-faint)" }}>
                DIMENSIONS
              </div>
              <div style={{ color: "var(--ink-primary)" }}>
                {exif.width} × {exif.height}
              </div>
            </div>
            <div>
              <div className="text-[9px]" style={{ color: "var(--ink-faint)" }}>
                SIZE
              </div>
              <div style={{ color: "var(--ink-primary)" }}>{exif.fileSizeLabel}</div>
            </div>
            <div>
              <div className="text-[9px]" style={{ color: "var(--ink-faint)" }}>
                PIXEL FMT
              </div>
              <div style={{ color: "var(--ink-primary)" }}>{exif.pixFmt}</div>
            </div>
            <div>
              <div className="text-[9px]" style={{ color: "var(--ink-faint)" }}>
                COLOR SPACE
              </div>
              <div style={{ color: "var(--ink-primary)" }}>{exif.colorSpace}</div>
            </div>
          </div>

          {exif.tags.length === 0 ? (
            <p className="text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
              No embedded EXIF / metadata tags found.
            </p>
          ) : (
            <div className="space-y-2.5">
              {exif.tags.map((tag) => (
                <div key={tag.key} className="text-[11px]">
                  <div className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
                    {tag.key}
                  </div>
                  <div className="font-light break-all" style={{ color: "var(--ink-primary)" }}>
                    {tag.value}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
          Metadata unavailable.
        </p>
      )}

      <div className="pt-4 border-t" style={{ borderColor: "var(--rule)" }}>
        <button
          onClick={onStripOnly}
          className="w-full h-8 px-3 rounded-[2px] border flex items-center justify-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
        >
          <ShieldOff className="w-3.5 h-3.5 stroke-[1.35]" />
          <span>Save Clean Copy (No EXIF)</span>
        </button>
      </div>
    </>
  );
}
