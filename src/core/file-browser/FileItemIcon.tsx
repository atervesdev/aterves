import type { CSSProperties } from "react";
import {
  FileCode2,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  Music,
} from "lucide-react";
import type { FileCategory } from "../types";

export interface FileItemIconProps {
  category: FileCategory;
  ext?: string;
  className?: string;
  style?: CSSProperties;
  /**
   * "themed" applies var(--accent) to folders and var(--ink-secondary) to files
   * unless style.color overrides it. "inherit" leaves color to the parent element.
   */
  colorMode?: "themed" | "inherit";
}

export function FileItemIcon({
  category,
  className = "w-4 h-4 stroke-[1.35] shrink-0",
  style,
  colorMode = "themed",
}: FileItemIconProps) {
  const defaultColor =
    colorMode === "themed"
      ? category === "folder"
        ? "var(--accent)"
        : "var(--ink-secondary)"
      : undefined;

  const mergedStyle: CSSProperties | undefined =
    defaultColor || style
      ? {
          ...(defaultColor ? { color: defaultColor } : undefined),
          ...style,
        }
      : undefined;

  switch (category) {
    case "folder":
      return <Folder className={className} style={mergedStyle} />;
    case "image":
      return <ImageIcon className={className} style={mergedStyle} />;
    case "video":
      return <Film className={className} style={mergedStyle} />;
    case "audio":
      return <Music className={className} style={mergedStyle} />;
    case "code":
      return <FileCode2 className={className} style={mergedStyle} />;
    default:
      return <FileText className={className} style={mergedStyle} />;
  }
}
