export { FileItemIcon, type FileItemIconProps } from "./FileItemIcon";
export {
  InlineNewFolderRow,
  type InlineNewFolderRowProps,
} from "./InlineNewFolderRow";
export {
  FileBrowserBatchDock,
  BatchDockButton,
  BatchDockClipboardRename,
  type FileBrowserBatchDockProps,
  type BatchDockButtonProps,
  type BatchDockButtonVariant,
  type BatchDockClipboardRenameProps,
} from "./FileBrowserBatchDock";
export {
  useFileBrowserShortcuts,
  type UseFileBrowserShortcutsOptions,
} from "./useFileBrowserShortcuts";
export {
  validateFilename,
  suggestUniqueFilename,
  type FilenameValidationResult,
} from "./filenameValidation";
export {
  normalizePathKey,
  buildPathSet,
  computeGridColumns,
  computeArrowDelta,
  computeArrowNextIndex,
  isTextInputTarget,
  isHtmlExtension,
  resolveConflictStrategy,
  extractParentRelDir,
  libraryItemToWorkspaceItem,
  pcEntryToWorkspaceItem,
  ashtrayItemToWorkspaceItem,
  searchHitToWorkspaceItem,
  type ArrowDirectionKey,
  type PcEntryLike,
  type SearchHitLike,
} from "./fileBrowserHelpers";
