import { Lock, LockOpen } from "lucide-react";
import type { AtervesModule, WorkspaceItem } from "../../core/types";
import { VaultMoveUnlockModal } from "./modals/VaultMoveUnlockModal";
import { VaultPane } from "./VaultPane";

export const VAULT_MOVE_MODAL_ID = "vault:move-unlock";

export interface VaultMoveModalPayload {
  items: WorkspaceItem[];
  copyMode: boolean;
}

export const vaultModule: AtervesModule = {
  id: "vault",
  code: "PLG.31",
  name: "Vault",
  jpName: "金庫",
  category: "workspace",
  order: 6,
  enabled: true,
  tab: {
    title: "Vault",
    jpTitle: "金庫",
    titleKey: "vaultTitle",
    icon: "lock",
    singleton: true,
  },
  sidebar: {
    section: "pillars",
    label: "Vault",
    jpLabel: "金庫",
    labelKey: "vaultTitle",
    icon: "lock",
    order: 60,
  },
  statusBarItems: [
    {
      id: "vault:status-pill",
      align: "right",
      order: 20,
      render: (ctx) => {
        if (!ctx.shell?.vaultStatus?.unlocked) return null;
        return (
          <div className="flex items-center gap-1.5 h-full px-1.5">
            <button
              type="button"
              onClick={ctx.openVault}
              className="flex items-center gap-1 hover:opacity-80 cursor-pointer"
              title="Open Vault"
            >
              <LockOpen className="w-3 h-3 stroke-[1.5]" style={{ color: "var(--accent)" }} />
              <span style={{ color: "var(--ink-primary)" }}>VAULT</span>
            </button>
            <button
              type="button"
              onClick={ctx.lockVault}
              className="h-4 px-1 rounded-[2px] flex items-center gap-0.5 hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--accent)" }}
              title="Lock Vault (Ctrl+Shift+L)"
            >
              <Lock className="w-2.5 h-2.5 stroke-[1.6]" />
              <span>LOCK</span>
            </button>
          </div>
        );
      },
    },
  ],
  renderPane: ({ ctx }) => {
    const s = ctx.shell;
    if (!s) return null;
    return (
      <VaultPane
        t={ctx.t}
        bilingual={ctx.bilingual}
        workspaces={ctx.workspaces}
        activeWorkspaceId={ctx.activeWorkspaceId}
        vaultStatus={s.vaultStatus}
        refreshSignal={s.vaultRefreshTick}
        onStatusChange={s.setVaultStatus}
      />
    );
  },
  docs: {
    summary:
      "Zero-knowledge E2EE Vault (Argon2id + XChaCha20-Poly1305) for logins, TOTP 2FA, recovery keys & backup codes, API/.env secrets, secure notes, licenses, and encrypted files.",
    capabilities: [
      "Bitwarden-style Master Password envelope encryption with 6 downloadable single-use Recovery Keys",
      "Regenerate recovery keys anytime while unlocked (invalidates previous keys)",
      "Zero-knowledge encrypted Folders to group logins, recovery codes, API keys, and files by account or context",
      "Move or drag-and-drop workspace files straight into encrypted Vault storage with in-memory preview/edit",
      "Windows Win+V / Cloud Clipboard exclusion with auto-clear timer and strict isolation from AI & Global Search",
    ],
    shortcuts: ["Ctrl+Shift+L — Lock Vault immediately"],
    aiContext:
      "PLG.31 Vault is an end-to-end encrypted local secret & file safe. AI tools and Global Search have zero access to Vault contents.",
  },
  contextActions: [
    {
      id: "vault:move-to-vault",
      moduleId: "vault",
      label: "Move to Vault (Encrypt)",
      target: "item",
      categories: ["code", "video", "audio", "image", "text"],
      secondary: true,
      group: "transfer",
    },
  ],
  onAction: (action, item, ctx) => {
    if (action.id === "vault:move-to-vault" && item) {
      let targets: WorkspaceItem[];
      if (ctx.selectedIds.includes(item.id) && ctx.selectedIds.length > 1) {
        const set = new Set(ctx.selectedIds);
        targets = ctx.items.filter(
          (i) => set.has(i.id) && i.category !== "folder"
        );
      } else {
        targets = item.category !== "folder" ? [item] : [];
      }
      if (targets.length > 0) {
        void ctx.moveItemsToVault(targets, false);
      }
    }
  },
  renderModal: (ctx) => {
    if (ctx.activeModal?.id !== VAULT_MOVE_MODAL_ID) return null;
    const payload = ctx.activeModal.payload as VaultMoveModalPayload | undefined;
    if (!payload || payload.items.length === 0) return null;
    return (
      <VaultMoveUnlockModal
        items={payload.items}
        initialCopyMode={payload.copyMode}
        onClose={ctx.closeModal}
        onOpenVault={ctx.openVault}
        onUnlockedAndMove={async (items, copyMode) => {
          await ctx.moveItemsToVault(items, copyMode);
        }}
      />
    );
  },
};

export { VaultPane };
export { vaultGetStatus, vaultImportFile, vaultLock, vaultTouch } from "./api";
export type { VaultStatus } from "./types";
