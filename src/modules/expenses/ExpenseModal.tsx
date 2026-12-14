import { useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  Archive,
  ArrowRightLeft,
  Banknote,
  Building2,
  Coins,
  CreditCard,
  Edit3,
  Paperclip,
  Plus,
  Smartphone,
  Trash2,
  Wallet as WalletIcon,
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type { WorkspaceEntry } from "../../core/types";
import { Button, Input, Modal } from "../../core/ui";
import {
  EXPENSE_CATEGORIES,
  formatLedgerMoney,
  INCOME_CATEGORIES,
  WALLET_QUICK_PRESETS,
  WALLET_TYPES,
  type ExpenseBudget,
  type ExpenseCurrency,
  type ExpenseEntry,
  type ExpenseInput,
  type ExpenseKind,
  type ExpenseWallet,
  type UpsertBudgetInput,
  type WalletBalanceSummary,
  type WalletInput,
  type WalletType,
} from "./api";

export function WalletTypeIcon({
  type,
  className = "w-3.5 h-3.5 stroke-[1.4]",
}: {
  type: string;
  className?: string;
}) {
  switch (type) {
    case "cash":
      return <Banknote className={className} />;
    case "ewallet":
      return <Smartphone className={className} />;
    case "bank":
      return <Building2 className={className} />;
    case "card":
      return <CreditCard className={className} />;
    case "crypto":
      return <Coins className={className} />;
    default:
      return <WalletIcon className={className} />;
  }
}

interface ExpenseFormModalProps {
  t: Dictionary;
  workspaces: WorkspaceEntry[];
  wallets: ExpenseWallet[];
  defaultWorkspaceId?: string;
  defaultWalletId?: string;
  defaultCurrency?: ExpenseCurrency;
  initialEntry?: ExpenseEntry | null;
  prefillReceipt?: { path: string; workspaceId: string; title?: string } | null;
  onClose: () => void;
  onSave: (input: ExpenseInput, editingId?: string) => Promise<void>;
  onCreateWallet?: (input: WalletInput) => Promise<ExpenseWallet>;
}

export function ExpenseFormModal({
  t,
  workspaces,
  wallets,
  defaultWorkspaceId = "",
  defaultWalletId = "",
  defaultCurrency = "IDR",
  initialEntry,
  prefillReceipt,
  onClose,
  onSave,
  onCreateWallet,
}: ExpenseFormModalProps) {
  const activeWallets = wallets.filter((w) => !w.archived || w.id === initialEntry?.walletId);
  const fallbackWallet = activeWallets[0] ?? wallets[0];

  const initialWalletId =
    initialEntry?.walletId || defaultWalletId || fallbackWallet?.id || "";
  const initialWalletObj = wallets.find((w) => w.id === initialWalletId);

  const today = new Date().toISOString().slice(0, 10);
  const [kind, setKind] = useState<ExpenseKind>(initialEntry?.kind ?? "expense");
  const [walletId, setWalletId] = useState(initialWalletId);
  const [transferToWalletId, setTransferToWalletId] = useState(
    initialEntry?.transferToWalletId ||
      activeWallets.find((w) => w.id !== initialWalletId)?.id ||
      ""
  );
  const [title, setTitle] = useState(
    initialEntry?.title ?? prefillReceipt?.title ?? ""
  );
  const [amount, setAmount] = useState(
    initialEntry ? String(initialEntry.amount) : ""
  );
  const [currency, setCurrency] = useState(
    initialEntry?.currency ?? initialWalletObj?.currency ?? defaultCurrency
  );
  const [category, setCategory] = useState(
    initialEntry?.category ??
      (kind === "income" ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0])
  );
  const [vendor, setVendor] = useState(initialEntry?.vendor ?? "");
  const [date, setDate] = useState(initialEntry?.date ?? today);
  const [workspaceId, setWorkspaceId] = useState(
    initialEntry?.workspaceId ?? prefillReceipt?.workspaceId ?? defaultWorkspaceId
  );
  const [recurring, setRecurring] = useState(initialEntry?.recurring ?? "none");
  const [tagsText, setTagsText] = useState(initialEntry?.tags.join(", ") ?? "");
  const [note, setNote] = useState(initialEntry?.note ?? "");
  const [receiptPath, setReceiptPath] = useState(
    initialEntry?.receiptPath ?? prefillReceipt?.path ?? ""
  );
  const [receiptWorkspaceId, setReceiptWorkspaceId] = useState(
    initialEntry?.receiptWorkspaceId ?? prefillReceipt?.workspaceId ?? ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inline quick wallet creation inside the transaction form
  const [addingWallet, setAddingWallet] = useState(false);
  const [newWalName, setNewWalName] = useState("");
  const [newWalType, setNewWalType] = useState<WalletType>("ewallet");
  const [newWalCur, setNewWalCur] = useState<ExpenseCurrency>(defaultCurrency);

  const categories = kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const handleKindChange = (nextKind: ExpenseKind) => {
    setKind(nextKind);
    if (nextKind === "transfer") {
      if (!transferToWalletId || transferToWalletId === walletId) {
        const other = activeWallets.find((w) => w.id !== walletId);
        if (other) setTransferToWalletId(other.id);
      }
      if (!title.trim()) setTitle("Wallet Transfer");
      return;
    }
    const list = nextKind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!(list as readonly string[]).includes(category)) {
      setCategory(list[0]);
    }
  };

  const handleWalletSelect = (nextId: string) => {
    setWalletId(nextId);
    const w = wallets.find((it) => it.id === nextId);
    if (w && !initialEntry) {
      setCurrency(w.currency);
    }
    if (kind === "transfer" && transferToWalletId === nextId) {
      const other = activeWallets.find((it) => it.id !== nextId);
      setTransferToWalletId(other?.id ?? "");
    }
  };

  const handleInlineCreateWallet = async () => {
    if (!onCreateWallet || !newWalName.trim()) return;
    try {
      const created = await onCreateWallet({
        name: newWalName.trim(),
        walletType: newWalType,
        currency: newWalCur,
        initialBalance: 0,
      });
      setWalletId(created.id);
      setCurrency(created.currency);
      setNewWalName("");
      setAddingWallet(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const pickReceiptFile = async () => {
    if (!isTauriRuntime()) return;
    try {
      const selected = await openDialog({
        multiple: false,
        title: "Attach Receipt / Invoice File",
        filters: [
          { name: "Receipts & Docs", extensions: ["png", "jpg", "jpeg", "webp", "pdf", "txt", "csv"] },
          { name: "All Files", extensions: ["*"] },
        ],
      });
      if (typeof selected === "string" && selected) {
        setReceiptPath(selected);
        setReceiptWorkspaceId("");
      }
    } catch (err) {
      console.error("Receipt picker failed:", err);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!walletId) {
      setError("Please select or create a wallet first.");
      return;
    }
    if (kind === "transfer" && (!transferToWalletId || transferToWalletId === walletId)) {
      setError("Please select a different destination wallet for the transfer.");
      return;
    }
    if (!title.trim()) {
      setError("Title is required.");
      return;
    }
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setError("Enter a valid positive amount.");
      return;
    }
    const chosenWallet = wallets.find((w) => w.id === walletId);
    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          workspaceId,
          walletId,
          transferToWalletId: kind === "transfer" ? transferToWalletId : "",
          kind,
          amount: numeric,
          currency,
          category: kind === "transfer" ? "Transfer" : category,
          title: title.trim(),
          vendor: vendor.trim(),
          date,
          paymentMethod: chosenWallet?.name ?? "Wallet",
          recurring,
          tags: tagsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          note: note.trim(),
          receiptPath: receiptPath.trim(),
          receiptWorkspaceId,
        },
        initialEntry?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={initialEntry ? "Edit Ledger Entry" : "Log Transaction"}
      size="md"
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="p-4 space-y-3.5">
        {/* Kind Toggle: Expense / Income / Transfer */}
        <div
          className="grid grid-cols-3 border rounded-[2px] overflow-hidden font-mono-tech text-[10px]"
          style={{ borderColor: "var(--rule-strong)" }}
        >
          <button
            type="button"
            onClick={() => handleKindChange("expense")}
            className="h-8 cursor-pointer transition-colors"
            style={{
              backgroundColor: kind === "expense" ? "var(--accent)" : "transparent",
              color: kind === "expense" ? "var(--accent-ink)" : "var(--ink-muted)",
            }}
          >
            EXPENSE / 支出
          </button>
          <button
            type="button"
            onClick={() => handleKindChange("income")}
            className="h-8 border-l cursor-pointer transition-colors"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: kind === "income" ? "var(--accent)" : "transparent",
              color: kind === "income" ? "var(--accent-ink)" : "var(--ink-muted)",
            }}
          >
            INCOME / 収入
          </button>
          <button
            type="button"
            onClick={() => handleKindChange("transfer")}
            className="h-8 border-l cursor-pointer transition-colors"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: kind === "transfer" ? "var(--accent)" : "transparent",
              color: kind === "transfer" ? "var(--accent-ink)" : "var(--ink-muted)",
            }}
          >
            TRANSFER / 振替
          </button>
        </div>

        {/* Required Wallet Selector Row */}
        <div
          className="p-2.5 border rounded-[2px] space-y-2"
          style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-canvas)" }}
        >
          <div className="flex items-center justify-between">
            <label className="font-mono-tech text-[9.5px] tracking-[0.12em]" style={{ color: "var(--ink-faint)" }}>
              {kind === "transfer" ? "FROM WALLET → TO WALLET *" : "WALLET / ACCOUNT *"}
            </label>
            {onCreateWallet && (
              <button
                type="button"
                onClick={() => setAddingWallet((v) => !v)}
                className="font-mono-tech text-[9.5px] hover:underline cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                {addingWallet ? "Cancel" : "+ New Wallet"}
              </button>
            )}
          </div>

          <div className={kind === "transfer" ? "grid grid-cols-[1fr_20px_1fr] items-center gap-1.5" : ""}>
            <select
              value={walletId}
              onChange={(e) => handleWalletSelect(e.target.value)}
              className="w-full h-8 px-2 border rounded-[2px] text-[12px] outline-none"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: !walletId ? "var(--accent)" : "var(--rule-strong)",
                color: "var(--ink-primary)",
              }}
            >
              {activeWallets.length === 0 && <option value="">No wallets — add one first</option>}
              {activeWallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.currency} · {w.walletType})
                </option>
              ))}
            </select>

            {kind === "transfer" && (
              <>
                <ArrowRightLeft className="w-3.5 h-3.5 mx-auto" style={{ color: "var(--accent)" }} />
                <select
                  value={transferToWalletId}
                  onChange={(e) => setTransferToWalletId(e.target.value)}
                  className="w-full h-8 px-2 border rounded-[2px] text-[12px] outline-none"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--rule-strong)",
                    color: "var(--ink-primary)",
                  }}
                >
                  <option value="">Select destination…</option>
                  {activeWallets
                    .filter((w) => w.id !== walletId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.currency} · {w.walletType})
                      </option>
                    ))}
                </select>
              </>
            )}
          </div>

          {addingWallet && (
            <div className="pt-1.5 border-t flex items-center gap-1.5" style={{ borderColor: "var(--rule)" }}>
              <Input
                value={newWalName}
                onChange={(e) => setNewWalName(e.target.value)}
                placeholder="Wallet name (e.g. GoPay, BCA, Cash)"
                className="flex-1 text-[11.5px]"
              />
              <select
                value={newWalType}
                onChange={(e) => setNewWalType(e.target.value as WalletType)}
                className="h-8 px-1.5 border rounded-[2px] text-[11px]"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                  color: "var(--ink-primary)",
                }}
              >
                {WALLET_TYPES.map((wt) => (
                  <option key={wt.id} value={wt.id}>
                    {wt.label}
                  </option>
                ))}
              </select>
              <select
                value={newWalCur}
                onChange={(e) => setNewWalCur(e.target.value as ExpenseCurrency)}
                className="h-8 px-1.5 border rounded-[2px] font-mono-tech text-[10.5px]"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                  color: "var(--ink-primary)",
                }}
              >
                <option value="IDR">IDR</option>
                <option value="USD">USD</option>
                <option value="JPY">JPY</option>
              </select>
              <Button type="button" variant="primary" onClick={() => void handleInlineCreateWallet()}>
                Add
              </Button>
            </div>
          )}
        </div>

        {/* Title & Amount */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_130px_84px] gap-2">
          <div>
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              TITLE *
            </label>
            <Input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                kind === "transfer"
                  ? "Top-up GoPay from Bank"
                  : kind === "income"
                  ? "Client Invoice #04"
                  : "Cloudflare Pro / Studio Coffee"
              }
            />
          </div>
          <div>
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              AMOUNT *
            </label>
            <Input
              type="number"
              step="any"
              min="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="font-mono-tech text-right"
            />
          </div>
          <div>
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              CURRENCY
            </label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full h-8 px-2 border rounded-[2px] font-mono-tech text-[11px] outline-none"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--rule-strong)",
                color: "var(--ink-primary)",
              }}
            >
              <option value="IDR">IDR</option>
              <option value="USD">USD</option>
              <option value="JPY">JPY</option>
            </select>
          </div>
        </div>

        {/* Date, Category, Scope */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              DATE
            </label>
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="font-mono-tech text-[11px]"
            />
          </div>
          <div>
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              CATEGORY
            </label>
            {kind === "transfer" ? (
              <Input value="Transfer" disabled className="text-[11.5px] opacity-70" />
            ) : (
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-8 px-2 border rounded-[2px] text-[11.5px] outline-none"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div>
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              SCOPE / WORKSPACE
            </label>
            <select
              value={workspaceId}
              onChange={(e) => setWorkspaceId(e.target.value)}
              className="w-full h-8 px-2 border rounded-[2px] text-[11.5px] outline-none"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--rule-strong)",
                color: "var(--ink-primary)",
              }}
            >
              <option value="">Personal / General</option>
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Vendor, Recurring, Tags */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              VENDOR / PAYEE
            </label>
            <Input
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              placeholder="e.g. AWS, Tokopedia"
            />
          </div>
          <div>
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              RECURRING
            </label>
            <select
              value={recurring}
              onChange={(e) => setRecurring(e.target.value)}
              className="w-full h-8 px-2 border rounded-[2px] text-[11.5px] outline-none"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--rule-strong)",
                color: "var(--ink-primary)",
              }}
            >
              <option value="none">One-time</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
          </div>
          <div>
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              TAGS
            </label>
            <Input
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="tax, client-a"
            />
          </div>
        </div>

        {/* Receipt & Note */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              RECEIPT / INVOICE FILE
            </label>
            <div className="flex items-center gap-1.5">
              <Input
                value={receiptPath}
                onChange={(e) => setReceiptPath(e.target.value)}
                placeholder="Attach image or PDF…"
                className="font-mono-tech text-[10.5px] flex-1"
              />
              {isTauriRuntime() && (
                <button
                  type="button"
                  onClick={() => void pickReceiptFile()}
                  className="h-8 px-2 border rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ borderColor: "var(--rule-strong)", color: "var(--ink-secondary)" }}
                  title="Browse file"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                </button>
              )}
              {receiptPath && (
                <button
                  type="button"
                  onClick={() => {
                    setReceiptPath("");
                    setReceiptWorkspaceId("");
                  }}
                  className="h-8 px-2 border rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <div>
            <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
              NOTE
            </label>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional memo or reference…"
            />
          </div>
        </div>

        {error && (
          <div className="font-mono-tech text-[10.5px]" style={{ color: "var(--accent)" }}>
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" type="button" onClick={onClose}>
            {t.newFileCancel}
          </Button>
          <Button variant="primary" type="submit" disabled={saving || !walletId}>
            {saving ? "Saving…" : initialEntry ? "Save Changes" : "Save Entry"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Wallet Manager Modal (Add / Edit / Archive / Delete Wallets) ───────────

interface WalletManagerModalProps {
  wallets: ExpenseWallet[];
  balances: Map<string, WalletBalanceSummary>;
  defaultCurrency: ExpenseCurrency;
  onClose: () => void;
  onCreate: (input: WalletInput) => Promise<void>;
  onUpdate: (id: string, input: WalletInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function WalletManagerModal({
  wallets,
  balances,
  defaultCurrency,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: WalletManagerModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [walletType, setWalletType] = useState<WalletType>("ewallet");
  const [currency, setCurrency] = useState<ExpenseCurrency>(defaultCurrency);
  const [initialBalance, setInitialBalance] = useState("0");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setWalletType("ewallet");
    setCurrency(defaultCurrency);
    setInitialBalance("0");
    setNote("");
    setError(null);
  };

  const startEdit = (w: ExpenseWallet) => {
    setEditingId(w.id);
    setName(w.name);
    setWalletType((w.walletType as WalletType) || "other");
    setCurrency((w.currency as ExpenseCurrency) || defaultCurrency);
    setInitialBalance(String(w.initialBalance));
    setNote(w.note);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Wallet name is required.");
      return;
    }
    const initBal = Number(initialBalance) || 0;
    setSaving(true);
    setError(null);
    try {
      const payload: WalletInput = {
        name: name.trim(),
        walletType,
        currency,
        initialBalance: initBal,
        note: note.trim(),
        archived: editingId
          ? wallets.find((w) => w.id === editingId)?.archived ?? false
          : false,
      };
      if (editingId) {
        await onUpdate(editingId, payload);
      } else {
        await onCreate(payload);
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await onDelete(id);
      if (editingId === id) resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Modal title="Wallets & Accounts / 口座・財布" size="lg" onClose={onClose}>
      <div className="p-4 space-y-4 max-h-[82vh] overflow-y-auto">
        {/* Quick Preset Chips */}
        {!editingId && (
          <div className="space-y-1.5">
            <div className="font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
              QUICK TEMPLATES
            </div>
            <div className="flex flex-wrap gap-1.5">
              {WALLET_QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    setName(preset.name);
                    setWalletType(preset.walletType);
                    setCurrency(preset.currency);
                  }}
                  className="px-2 py-1 border rounded-[2px] font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer flex items-center gap-1.5"
                  style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
                >
                  <WalletTypeIcon type={preset.walletType} className="w-3 h-3" />
                  <span>{preset.name}</span>
                  <span style={{ color: "var(--ink-faint)" }}>{preset.currency}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Add / Edit Wallet Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="p-3 border rounded-[2px] space-y-3"
          style={{ borderColor: "var(--rule-strong)", backgroundColor: "var(--bg-canvas)" }}
        >
          <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
            <span>{editingId ? "EDIT WALLET" : "ADD NEW WALLET"}</span>
            {editingId && (
              <button type="button" onClick={resetForm} className="hover:underline cursor-pointer" style={{ color: "var(--accent)" }}>
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_120px_84px_130px] gap-2">
            <div>
              <label className="block font-mono-tech text-[9px] mb-1" style={{ color: "var(--ink-faint)" }}>
                NAME *
              </label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. GoPay, Cash, BCA, Wise"
              />
            </div>
            <div>
              <label className="block font-mono-tech text-[9px] mb-1" style={{ color: "var(--ink-faint)" }}>
                TYPE
              </label>
              <select
                value={walletType}
                onChange={(e) => setWalletType(e.target.value as WalletType)}
                className="w-full h-8 px-2 border rounded-[2px] text-[11.5px] outline-none"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              >
                {WALLET_TYPES.map((wt) => (
                  <option key={wt.id} value={wt.id}>
                    {wt.label} ({wt.jp})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono-tech text-[9px] mb-1" style={{ color: "var(--ink-faint)" }}>
                CURRENCY
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as ExpenseCurrency)}
                className="w-full h-8 px-2 border rounded-[2px] font-mono-tech text-[11px] outline-none"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              >
                <option value="IDR">IDR</option>
                <option value="USD">USD</option>
                <option value="JPY">JPY</option>
              </select>
            </div>
            <div>
              <label className="block font-mono-tech text-[9px] mb-1" style={{ color: "var(--ink-faint)" }}>
                OPENING BAL.
              </label>
              <Input
                type="number"
                step="any"
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
                className="font-mono-tech text-right"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (account last 4 digits, purpose…)"
              className="flex-1"
            />
            <Button variant="primary" type="submit" disabled={saving || !name.trim()}>
              <Plus className="w-3.5 h-3.5" />
              <span>{editingId ? "Update Wallet" : "Add Wallet"}</span>
            </Button>
          </div>

          {error && (
            <div className="font-mono-tech text-[10.5px]" style={{ color: "var(--accent)" }}>
              {error}
            </div>
          )}
        </form>

        {/* Existing Wallets List */}
        <div className="space-y-2">
          <div className="font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
            YOUR WALLETS ({wallets.length})
          </div>
          <div className="divide-y border rounded-[2px]" style={{ borderColor: "var(--rule)" }}>
            {wallets.map((w) => {
              const summary = balances.get(w.id);
              const bal = summary?.balance ?? w.initialBalance;
              return (
                <div
                  key={w.id}
                  className="px-3 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)]"
                  style={{ opacity: w.archived ? 0.55 : 1 }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span style={{ color: "var(--accent)" }}>
                      <WalletTypeIcon type={w.walletType} className="w-4 h-4 stroke-[1.4]" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[12.5px] font-medium truncate" style={{ color: "var(--ink-primary)" }}>
                          {w.name}
                        </span>
                        <span
                          className="font-mono-tech text-[9px] uppercase px-1.5 py-[1px] border rounded-[2px]"
                          style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                        >
                          {w.walletType} · {w.currency}
                        </span>
                        {w.archived && (
                          <span className="font-mono-tech text-[9px] uppercase" style={{ color: "var(--ink-faint)" }}>
                            ARCHIVED
                          </span>
                        )}
                      </div>
                      <div className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
                        Opening {formatLedgerMoney(w.initialBalance, w.currency)} · {summary?.txCount ?? 0} tx
                        {w.note ? ` · ${w.note}` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="font-mono-tech text-[12px] tabular-nums mr-1"
                      style={{ color: bal < 0 ? "var(--accent)" : "var(--ink-primary)" }}
                    >
                      {formatLedgerMoney(bal, w.currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => startEdit(w)}
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                      title="Edit wallet"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdate(w.id, {
                          name: w.name,
                          walletType: w.walletType,
                          currency: w.currency,
                          initialBalance: w.initialBalance,
                          note: w.note,
                          archived: !w.archived,
                        })
                      }
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                      title={w.archived ? "Unarchive wallet" : "Archive wallet"}
                    >
                      <Archive className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(w.id)}
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                      style={{ color: "var(--ink-faint)" }}
                      title="Delete wallet (only if 0 linked transactions)"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ─── Budget Modal ───────────────────────────────────────────────────────────

interface BudgetModalProps {
  scope: string;
  month: string;
  displayCurrency: ExpenseCurrency;
  budgets: ExpenseBudget[];
  onClose: () => void;
  onSaveBudget: (input: UpsertBudgetInput) => Promise<void>;
  onDeleteBudget: (id: string) => Promise<void>;
}

export function BudgetModal({
  scope,
  month,
  displayCurrency,
  budgets,
  onClose,
  onSaveBudget,
  onDeleteBudget,
}: BudgetModalProps) {
  const [category, setCategory] = useState("__total__");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<ExpenseCurrency>(displayCurrency);
  const [applyDefault, setApplyDefault] = useState(true);
  const [saving, setSaving] = useState(false);

  const scopedBudgets = budgets.filter(
    (b) => b.scope === scope && (b.month === month || b.month === "default")
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return;
    setSaving(true);
    try {
      await onSaveBudget({
        scope,
        month: applyDefault ? "default" : month === "all" ? "default" : month,
        category,
        amount: num,
        currency,
      });
      setAmount("");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Monthly Budgets" size="md" onClose={onClose}>
      <div className="p-4 space-y-4">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <div className="grid grid-cols-[1fr_110px_80px] gap-2">
            <div>
              <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
                TARGET
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-8 px-2 border rounded-[2px] text-[11.5px] outline-none"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              >
                <option value="__total__">Total Monthly Cap</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
                LIMIT
              </label>
              <Input
                type="number"
                step="any"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="1500"
                className="font-mono-tech text-right"
              />
            </div>
            <div>
              <label className="block font-mono-tech text-[9.5px] mb-1" style={{ color: "var(--ink-faint)" }}>
                CUR
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as ExpenseCurrency)}
                className="w-full h-8 px-2 border rounded-[2px] font-mono-tech text-[11px] outline-none"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              >
                <option value="IDR">IDR</option>
                <option value="USD">USD</option>
                <option value="JPY">JPY</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-[11.5px] cursor-pointer" style={{ color: "var(--ink-muted)" }}>
              <input
                type="checkbox"
                checked={applyDefault}
                onChange={(e) => setApplyDefault(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Apply as recurring default monthly limit
            </label>
            <Button variant="primary" type="submit" disabled={saving || !amount}>
              Set Limit
            </Button>
          </div>
        </form>

        <div className="border-t pt-3 space-y-2" style={{ borderColor: "var(--rule)" }}>
          <div className="font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
            ACTIVE BUDGET RULES
          </div>
          {scopedBudgets.length === 0 ? (
            <div className="text-[12px] py-3 font-light" style={{ color: "var(--ink-muted)" }}>
              No budgets configured for this scope yet.
            </div>
          ) : (
            <div className="divide-y border rounded-[2px]" style={{ borderColor: "var(--rule)" }}>
              {scopedBudgets.map((b) => (
                <div key={b.id} className="px-3 py-2 flex items-center justify-between text-[12px]">
                  <div>
                    <span style={{ color: "var(--ink-primary)" }}>
                      {b.category === "__total__" ? "Total Monthly Cap" : b.category}
                    </span>
                    <span className="font-mono-tech text-[9.5px] ml-2" style={{ color: "var(--ink-faint)" }}>
                      ({b.month === "default" ? "Every month" : b.month})
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-tech text-[11.5px]" style={{ color: "var(--accent)" }}>
                      {b.amount.toLocaleString()} {b.currency}
                    </span>
                    <button
                      type="button"
                      onClick={() => void onDeleteBudget(b.id)}
                      className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
