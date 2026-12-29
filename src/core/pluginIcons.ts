import type { ComponentType, CSSProperties } from "react";
import {
  Bookmark,
  Boxes,
  Calculator,
  CheckSquare,
  Download,
  FileText,
  Film,
  Flame,
  Folder,
  GitBranch,
  GitCompare,
  HardDrive,
  Home,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Lock,
  Monitor,
  Music,
  Package,
  Palette,
  PlaySquare,
  Rss,
  Shield,
  Sparkles,
  StickyNote,
  Timer,
  Wallet,
  Wrench,
} from "lucide-react";
import type { PluginIconName } from "./types";

const PLUGIN_ICON_MAP: Record<
  PluginIconName,
  ComponentType<{ className?: string; style?: CSSProperties }>
> = {
  bookmark: Bookmark,
  boxes: Boxes,
  calculator: Calculator,
  "check-square": CheckSquare,
  download: Download,
  "file-text": FileText,
  film: Film,
  flame: Flame,
  folder: Folder,
  "git-branch": GitBranch,
  "git-compare": GitCompare,
  "hard-drive": HardDrive,
  home: Home,
  image: ImageIcon,
  layers: Layers,
  "layout-dashboard": LayoutDashboard,
  lock: Lock,
  monitor: Monitor,
  music: Music,
  package: Package,
  palette: Palette,
  "play-square": PlaySquare,
  rss: Rss,
  shield: Shield,
  sparkles: Sparkles,
  "sticky-note": StickyNote,
  timer: Timer,
  wallet: Wallet,
  wrench: Wrench,
};

export function resolvePluginIcon(
  name?: PluginIconName | string
): ComponentType<{ className?: string; style?: CSSProperties }> {
  if (!name) return Boxes;
  return PLUGIN_ICON_MAP[name as PluginIconName] ?? Boxes;
}
