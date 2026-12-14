import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  ArrowRight,
  ArrowRightLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Paperclip,
  Plus,
  Receipt,
  Repeat,
  Search,
  Sliders,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  Wallet,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type { WorkspaceEntry } from "../../core/types";
import { notifyInfo, notifySuccess, notifyWarning } from "../../core/notifications";
import {
  fetchHomeCurrency,
  loadCachedCurrency,
  saveCachedCurrency,
} from "../home/api";
import {
  bulkImportExpenses,
  computeWalletBalances,
  convertLedgerAmount,
  createExpense,
  createExpenseWallet,
  DEFAULT_FX_RATES,
  deleteExpense,
  deleteExpenseBudget,
  deleteExpenseWallet,
  EXPENSE_CATEGORIES,
  exportExpensesCsvFile,
  formatLedgerMoney,
  INCOME_CATEGORIES,
  listExpenseBudgets,
  listExpenses,
  listExpenseWallets,
  parseExpensesFromCsv,
  readExpensesCsvFile,
  serializeExpensesToCsv,
  updateExpense,
  updateExpenseWallet,
  upsertExpenseBudget,
  type ExpenseBudget,
  type ExpenseCurrency,
  type ExpenseEntry,
  type ExpenseInput,
  type ExpenseKind,
  type ExpenseWallet,
  type FxRates,
} from "./api";
import {
  BudgetModal,
  ExpenseFormModal,
  WalletManagerModal,
  WalletTypeIcon,
} from "./ExpenseModal";

interface ExpensesPaneProps {
  t: Dictionary;
  bilingual: boolean;
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  onOpenReceiptPath: (path: string, workspaceId?: string) => void;
  refreshSignal?: number;
}

function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, (m || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(ym: string): string {
  if (ym === "all") return "All Time";
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short" });
}

export function ExpensesPane({
  t,
  bilingual,
  workspaces,
  activeWorkspaceId,
  onOpenReceiptPath,
  refreshSignal = 0,
}: ExpensesPaneProps) {
  // All entries across all workspaces (needed for exact global wallet balances)
  const [allEntries, setAllEntries] = useState<ExpenseEntry[]>([]);
  const [wallets, setWallets] = useState<ExpenseWallet[]>([]);
  const [budgets, setBudgets] = useState<ExpenseBudget[]>([]);
  const [scope, setScope] = useState<"all" | "__personal__" | "workspace">("all");
  const [month, setMonth] = useState<string>(() => getCurrentMonth());
  const [walletFilter, setWalletFilter] = useState<string>("all");
  const [displayCurrency, setDisplayCurrency] = useState<ExpenseCurrency>(() => {
    try {
      const saved = window.localStorage.getItem("atelier:expenses:currency:v1");
      if (saved === "USD" || saved === "JPY" || saved === "IDR") return saved;
    } catch {
      // ignore
    }
    return "IDR";
  });
  const [fxRates, setFxRates] = useState<FxRates>(() => {
    const cached = loadCachedCurrency();
    return cached
      ? { usd: cached.usd || 1, jpy: cached.jpy || 155, idr: cached.idr || 16200 }
      : DEFAULT_FX_RATES;
  });

  // Filters
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | ExpenseKind>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  // Quick-add bar state
  const [qKind, setQKind] = useState<ExpenseKind>("expense");
  const [qWalletId, setQWalletId] = useState<string>("");
  const [qTransferToId, setQTransferToId] = useState<string>("");
  const [qTitle, setQTitle] = useState("");
  const [qAmount, setQAmount] = useState("");
  const [qCurrency, setQCurrency] = useState<ExpenseCurrency>(displayCurrency);
  const [qCategory, setQCategory] = useState<string>(EXPENSE_CATEGORIES[0]);

  // Modals & status toast
  const [formOpen, setFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ExpenseEntry | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const toast: string | null = null;
  const csvFileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    const lower = msg.toLowerCase();
    if (lower.includes("first") || lower.includes("before") || lower.includes("no valid") || lower.includes("different")) {
      notifyWarning(msg, {
        category: "module",
        source: "MOD.20 Ledger",
      });
    } else if (lower.includes("deleted") || lower.includes("removed")) {
      notifyInfo(msg, {
        category: "module",
        source: "MOD.20 Ledger",
      });
    } else {
      notifySuccess(msg, {
        category: "module",
        source: "MOD.20 Ledger",
      });
    }
  };

  const handleCurrencyChange = (next: ExpenseCurrency) => {
    setDisplayCurrency(next);
    try {
      window.localStorage.setItem("atelier:expenses:currency:v1", next);
    } catch {
      // ignore
    }
  };

  const resolvedScopeKey = scope === "workspace" ? activeWorkspaceId : scope;

  const reloadAll = useCallback(async () => {
    try {
      const [fetchedEntries, fetchedWallets, fetchedBudgets] = await Promise.all([
        listExpenses("all", "all"),
        listExpenseWallets(),
        listExpenseBudgets(),
      ]);
      setAllEntries(fetchedEntries);
      setWallets(fetchedWallets);
      setBudgets(fetchedBudgets);
    } catch (err) {
      console.error("Failed to load expenses:", err);
    }
  }, []);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll, refreshSignal]);

  const activeWallets = useMemo(
    () => wallets.filter((w) => !w.archived),
    [wallets]
  );

  // Keep quick-add wallet valid when wallets load or filter changes
  useEffect(() => {
    if (activeWallets.length === 0) return;
    if (walletFilter !== "all" && activeWallets.some((w) => w.id === walletFilter)) {
      setQWalletId(walletFilter);
      const w = activeWallets.find((it) => it.id === walletFilter);
      if (w && (w.currency === "USD" || w.currency === "JPY" || w.currency === "IDR")) {
        setQCurrency(w.currency);
      }
      return;
    }
    if (!qWalletId || !activeWallets.some((w) => w.id === qWalletId)) {
      const first = activeWallets[0];
      setQWalletId(first.id);
      if (first.currency === "USD" || first.currency === "JPY" || first.currency === "IDR") {
        setQCurrency(first.currency);
      }
    }
  }, [activeWallets, walletFilter, qWalletId]);

  useEffect(() => {
    if (qKind === "transfer" && (!qTransferToId || qTransferToId === qWalletId)) {
      const other = activeWallets.find((w) => w.id !== qWalletId);
      setQTransferToId(other?.id ?? "");
    }
  }, [qKind, qWalletId, qTransferToId, activeWallets]);

  // Refresh FX rates once if stale
  useEffect(() => {
    const cached = loadCachedCurrency();
    const now = Math.floor(Date.now() / 1000);
    if (!cached || now - cached.fetchedAt > 3600) {
      void fetchHomeCurrency()
        .then((fx) => {
          saveCachedCurrency(fx);
          setFxRates({ usd: fx.usd || 1, jpy: fx.jpy || 155, idr: fx.idr || 16200 });
        })
        .catch(() => {});
    }
  }, []);

  const wsNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of workspaces) map.set(w.id, w.name);
    return map;
  }, [workspaces]);

  const walletMap = useMemo(() => {
    const map = new Map<string, ExpenseWallet>();
    for (const w of wallets) map.set(w.id, w);
    return map;
  }, [wallets]);

  // Live balances per wallet (computed across ALL entries so balances are always true)
  const walletBalances = useMemo(
    () => computeWalletBalances(wallets, allEntries, fxRates),
    [wallets, allEntries, fxRates]
  );

  // Total liquid balance across all active wallets (normalized to displayCurrency)
  const totalWalletsBalance = useMemo(() => {
    let total = 0;
    for (const w of activeWallets) {
      const sum = walletBalances.get(w.id);
      const nativeBal = sum ? sum.balance : w.initialBalance;
      total += convertLedgerAmount(nativeBal, w.currency, displayCurrency, fxRates);
    }
    return total;
  }, [activeWallets, walletBalances, displayCurrency, fxRates]);

  // Scope + Wallet filtered entries (all months)
  const scopedEntries = useMemo(() => {
    return allEntries.filter((e) => {
      if (scope === "__personal__" && e.workspaceId !== "") return false;
      if (scope === "workspace" && e.workspaceId !== activeWorkspaceId) return false;
      if (
        walletFilter !== "all" &&
        e.walletId !== walletFilter &&
        e.transferToWalletId !== walletFilter
      ) {
        return false;
      }
      return true;
    });
  }, [allEntries, scope, activeWorkspaceId, walletFilter]);

  // Month-scoped entries (before search/category filter) for KPIs & charts
  const monthEntries = useMemo(
    () =>
      month === "all"
        ? scopedEntries
        : scopedEntries.filter((e) => e.date.startsWith(month)),
    [scopedEntries, month]
  );

  // Filtered rows for table
  const visibleEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthEntries.filter((e) => {
      if (kindFilter !== "all" && e.kind !== kindFilter) return false;
      if (categoryFilter !== "all" && e.category !== categoryFilter) return false;
      if (q) {
        const wName = walletMap.get(e.walletId)?.name ?? "";
        const toName = e.transferToWalletId
          ? walletMap.get(e.transferToWalletId)?.name ?? ""
          : "";
        const hay = `${e.title} ${e.vendor} ${e.category} ${wName} ${toName} ${e.note} ${e.tags.join(" ")} ${e.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [monthEntries, kindFilter, categoryFilter, search, walletMap]);

  // Effective budget helper
  const getEffectiveBudget = useCallback(
    (categoryKey: string): number | null => {
      const exact = budgets.find(
        (b) => b.scope === resolvedScopeKey && b.month === month && b.category === categoryKey
      );
      const fallback = budgets.find(
        (b) => b.scope === resolvedScopeKey && b.month === "default" && b.category === categoryKey
      );
      const match = exact ?? fallback;
      if (!match) return null;
      return convertLedgerAmount(match.amount, match.currency, displayCurrency, fxRates);
    },
    [budgets, resolvedScopeKey, month, displayCurrency, fxRates]
  );

  // KPIs & Category Breakdown (transfers excluded from income/expense spend totals)
  const { totalIncome, totalExpense, netBalance, categoryStats, monthlyTrend } = useMemo(() => {
    let inc = 0;
    let exp = 0;
    const catTotals = new Map<string, number>();

    for (const e of monthEntries) {
      if (e.kind === "transfer") continue;
      const norm = convertLedgerAmount(e.amount, e.currency, displayCurrency, fxRates);
      if (e.kind === "income") {
        inc += norm;
      } else {
        exp += norm;
        catTotals.set(e.category, (catTotals.get(e.category) ?? 0) + norm);
      }
    }

    const cats = Array.from(catTotals.entries())
      .map(([name, value]) => ({
        name,
        value,
        sharePct: exp > 0 ? Math.round((value / exp) * 100) : 0,
        budget: getEffectiveBudget(name),
      }))
      .sort((a, b) => b.value - a.value);

    const anchor = month === "all" ? getCurrentMonth() : month;
    const months6: string[] = [];
    for (let i = 5; i >= 0; i--) {
      months6.push(shiftMonth(anchor, -i));
    }
    const trend = months6.map((ym) => {
      let mInc = 0;
      let mExp = 0;
      for (const e of scopedEntries) {
        if (e.kind === "transfer" || !e.date.startsWith(ym)) continue;
        const norm = convertLedgerAmount(e.amount, e.currency, displayCurrency, fxRates);
        if (e.kind === "income") mInc += norm;
        else mExp += norm;
      }
      return { ym, label: ym.slice(5), income: mInc, expense: mExp };
    });

    return {
      totalIncome: inc,
      totalExpense: exp,
      netBalance: inc - exp,
      categoryStats: cats,
      monthlyTrend: trend,
    };
  }, [monthEntries, scopedEntries, month, displayCurrency, fxRates, getEffectiveBudget]);

  const totalBudget = getEffectiveBudget("__total__");
  const totalBudgetPct =
    totalBudget && totalBudget > 0 ? Math.round((totalExpense / totalBudget) * 100) : null;
  const maxTrend = Math.max(1, ...monthlyTrend.flatMap((m) => [m.income, m.expense]));

  const handleSaveEntry = async (input: ExpenseInput, editingId?: string) => {
    if (editingId) {
      await updateExpense(editingId, input);
      showToast("Entry updated");
    } else {
      await createExpense(input);
      showToast("Transaction logged");
    }
    await reloadAll();
  };

  const cycleQuickKind = () => {
    const order: ExpenseKind[] = ["expense", "income", "transfer"];
    const next = order[(order.indexOf(qKind) + 1) % order.length];
    setQKind(next);
    if (next === "income") setQCategory(INCOME_CATEGORIES[0]);
    else if (next === "expense") setQCategory(EXPENSE_CATEGORIES[0]);
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(qAmount);
    if (!qWalletId) {
      showToast("Add or select a wallet first");
      setWalletModalOpen(true);
      return;
    }
    if (qKind === "transfer" && (!qTransferToId || qTransferToId === qWalletId)) {
      showToast("Select a different destination wallet");
      return;
    }
    const effectiveTitle =
      qTitle.trim() ||
      (qKind === "transfer"
        ? `${walletMap.get(qWalletId)?.name ?? "Wallet"} → ${walletMap.get(qTransferToId)?.name ?? "Wallet"}`
        : "");
    if (!effectiveTitle || !Number.isFinite(numeric) || numeric <= 0) return;

    await createExpense({
      workspaceId: scope === "workspace" ? activeWorkspaceId : "",
      walletId: qWalletId,
      transferToWalletId: qKind === "transfer" ? qTransferToId : "",
      kind: qKind,
      amount: numeric,
      currency: qCurrency,
      category: qKind === "transfer" ? "Transfer" : qCategory,
      title: effectiveTitle,
      paymentMethod: walletMap.get(qWalletId)?.name ?? "Wallet",
      date:
        month !== "all" && !new Date().toISOString().startsWith(month)
          ? `${month}-01`
          : new Date().toISOString().slice(0, 10),
    });
    setQTitle("");
    setQAmount("");
    showToast(qKind === "transfer" ? "Transfer logged" : "Logged");
    await reloadAll();
  };

  const handleExportCsv = async () => {
    const csv = serializeExpensesToCsv(visibleEntries, wallets);
    const defaultName = `atelier-ledger-${month}.csv`;
    if (isTauriRuntime()) {
      try {
        const target = await saveDialog({
          defaultPath: defaultName,
          filters: [{ name: "CSV Spreadsheet", extensions: ["csv"] }],
        });
        if (target) {
          await exportExpensesCsvFile(target, csv);
          showToast(`Exported ${visibleEntries.length} rows`);
        }
      } catch (err) {
        console.error("CSV export failed:", err);
      }
      return;
    }
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = defaultName;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${visibleEntries.length} rows`);
  };

  const handleImportCsv = async () => {
    const defaultWid =
      (walletFilter !== "all" ? walletFilter : activeWallets[0]?.id) ?? "";
    if (!defaultWid) {
      showToast("Create a wallet before importing CSV");
      setWalletModalOpen(true);
      return;
    }
    if (isTauriRuntime()) {
      try {
        const picked = await openDialog({
          multiple: false,
          title: "Import Transactions CSV",
          filters: [{ name: "CSV Files", extensions: ["csv"] }],
        });
        if (typeof picked === "string" && picked) {
          const text = await readExpensesCsvFile(picked);
          const parsed = parseExpensesFromCsv(
            text,
            wallets,
            defaultWid,
            scope === "workspace" ? activeWorkspaceId : "",
            displayCurrency
          );
          if (parsed.length === 0) {
            showToast("No valid rows found in CSV");
            return;
          }
          const count = await bulkImportExpenses(parsed);
          showToast(`Imported ${count} transactions`);
          await reloadAll();
        }
      } catch (err) {
        console.error("CSV import failed:", err);
      }
      return;
    }
    csvFileInputRef.current?.click();
  };

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Hidden browser CSV fallback input */}
      <input
        ref={csvFileInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const defaultWid =
            (walletFilter !== "all" ? walletFilter : activeWallets[0]?.id) ?? "";
          if (!file || !defaultWid) return;
          void file.text().then(async (txt) => {
            const parsed = parseExpensesFromCsv(
              txt,
              wallets,
              defaultWid,
              scope === "workspace" ? activeWorkspaceId : "",
              displayCurrency
            );
            const count = await bulkImportExpenses(parsed);
            showToast(`Imported ${count} transactions`);
            await reloadAll();
          });
          e.target.value = "";
        }}
      />

      {/* Top Bar */}
      <div
        className="h-12 shrink-0 px-5 border-b flex items-center justify-between gap-3 overflow-x-auto"
        style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-surface)" }}
      >
        <div className="flex items-center gap-2.5 shrink-0">
          <Wallet className="w-4 h-4 stroke-[1.4]" style={{ color: "var(--accent)" }} />
          <span className="text-[14px] font-light tracking-[0.02em]" style={{ color: "var(--ink-primary)" }}>
            {t.expensesTitle || "Expense Ledger"}
          </span>
          {bilingual && (
            <span className="font-jp-display text-[11px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
              出納帳
            </span>
          )}
          {toast && (
            <span
              className="font-mono-tech text-[9.5px] px-2 py-0.5 rounded-[2px]"
              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
            >
              {toast}
            </span>
          )}
        </div>

        {/* Scope, Month, Currency, Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            className="flex items-center border rounded-[2px] overflow-hidden font-mono-tech text-[9.5px]"
            style={{ borderColor: "var(--rule)" }}
          >
            {(
              [
                { id: "all", label: "ALL" },
                { id: "__personal__", label: "PERSONAL" },
                { id: "workspace", label: "WORKSPACE" },
              ] as const
            ).map((opt, idx) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScope(opt.id)}
                className={`h-7 px-2 cursor-pointer ${idx > 0 ? "border-l" : ""}`}
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: scope === opt.id ? "var(--bg-active)" : "transparent",
                  color: scope === opt.id ? "var(--ink-primary)" : "var(--ink-muted)",
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            className="flex items-center border rounded-[2px] font-mono-tech text-[10px]"
            style={{ borderColor: "var(--rule)" }}
          >
            <button
              type="button"
              onClick={() => setMonth((m) => (m === "all" ? getCurrentMonth() : shiftMonth(m, -1)))}
              className="w-6 h-7 flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setMonth((m) => (m === "all" ? getCurrentMonth() : "all"))}
              className="h-7 px-2 hover:bg-[var(--bg-hover)] cursor-pointer min-w-[78px]"
              style={{ color: "var(--ink-primary)" }}
              title="Click to toggle All Time / Current Month"
            >
              {formatMonthLabel(month)}
            </button>
            <button
              type="button"
              onClick={() => setMonth((m) => (m === "all" ? getCurrentMonth() : shiftMonth(m, 1)))}
              className="w-6 h-7 flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>

          <div
            className="flex items-center border rounded-[2px] overflow-hidden font-mono-tech text-[9.5px]"
            style={{ borderColor: "var(--rule)" }}
            title={`FX: 1 USD = ¥${Math.round(fxRates.jpy)} = Rp ${Math.round(fxRates.idr).toLocaleString()}`}
          >
            {(["IDR", "USD", "JPY"] as const).map((cur, idx) => (
              <button
                key={cur}
                type="button"
                onClick={() => handleCurrencyChange(cur)}
                className={`h-7 px-2 cursor-pointer ${idx > 0 ? "border-l" : ""}`}
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: displayCurrency === cur ? "var(--accent-soft)" : "transparent",
                  color: displayCurrency === cur ? "var(--accent)" : "var(--ink-muted)",
                }}
              >
                {cur}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setWalletModalOpen(true)}
            className="h-7 px-2.5 border rounded-[2px] flex items-center gap-1.5 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
          >
            <Wallet className="w-3 h-3" />
            <span>WALLETS ({activeWallets.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setBudgetModalOpen(true)}
            className="h-7 px-2.5 border rounded-[2px] flex items-center gap-1.5 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
          >
            <Sliders className="w-3 h-3" />
            <span>BUDGETS</span>
          </button>

          <button
            type="button"
            onClick={() => void handleImportCsv()}
            className="w-7 h-7 border rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
            title="Import CSV"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="w-7 h-7 border rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
            title="Export CSV"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingEntry(null);
              setFormOpen(true);
            }}
            className="h-7 px-3 rounded-[2px] flex items-center gap-1.5 font-mono-tech text-[10px] cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            <Plus className="w-3.5 h-3.5 stroke-[1.8]" />
            <span>LOG ENTRY</span>
          </button>
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        <div className="max-w-[1160px] mx-auto space-y-5">
          {/* Wallets / Accounts Strip */}
          <div className="space-y-2">
            <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
              <span>
                WALLETS &amp; ACCOUNTS · 口座・財布
                {walletFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setWalletFilter("all")}
                    className="ml-2 underline cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    CLEAR FILTER ({walletMap.get(walletFilter)?.name})
                  </button>
                )}
              </span>
              <span>
                TOTAL LIQUID: {formatLedgerMoney(totalWalletsBalance, displayCurrency)}
              </span>
            </div>

            <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1">
              {activeWallets.map((w) => {
                const summary = walletBalances.get(w.id);
                const nativeBal = summary ? summary.balance : w.initialBalance;
                const convertedBal = convertLedgerAmount(
                  nativeBal,
                  w.currency,
                  displayCurrency,
                  fxRates
                );
                const selected = walletFilter === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() =>
                      setWalletFilter((prev) => (prev === w.id ? "all" : w.id))
                    }
                    className="min-w-[184px] max-w-[220px] shrink-0 border rounded-[3px] px-3.5 py-3 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer relative"
                    style={{
                      backgroundColor: selected ? "var(--bg-active)" : "var(--bg-surface)",
                      borderColor: selected ? "var(--accent)" : "var(--rule)",
                    }}
                  >
                    {selected && (
                      <span
                        className="absolute top-0 left-0 right-0 h-[2px]"
                        style={{ backgroundColor: "var(--accent)" }}
                      />
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span style={{ color: "var(--accent)" }}>
                          <WalletTypeIcon type={w.walletType} className="w-3.5 h-3.5 stroke-[1.45]" />
                        </span>
                        <span
                          className="text-[12.5px] font-medium truncate"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {w.name}
                        </span>
                      </span>
                      <span
                        className="font-mono-tech text-[8.5px] uppercase px-1 py-[0.5px] border rounded-[2px] shrink-0"
                        style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                      >
                        {w.walletType}
                      </span>
                    </div>

                    <div
                      className="font-mono-tech text-[17px] font-light mt-2 tabular-nums truncate"
                      style={{ color: nativeBal < 0 ? "var(--accent)" : "var(--ink-primary)" }}
                    >
                      {formatLedgerMoney(nativeBal, w.currency)}
                    </div>

                    <div className="flex items-center justify-between font-mono-tech text-[9px] mt-1" style={{ color: "var(--ink-faint)" }}>
                      <span>
                        {w.currency.toUpperCase() !== displayCurrency
                          ? `≈ ${formatLedgerMoney(convertedBal, displayCurrency)}`
                          : `${summary?.txCount ?? 0} tx`}
                      </span>
                      <span>{w.currency}</span>
                    </div>
                  </button>
                );
              })}

              {/* Add Wallet Card */}
              <button
                type="button"
                onClick={() => setWalletModalOpen(true)}
                className="min-w-[136px] shrink-0 border border-dashed rounded-[3px] px-3 py-3 flex flex-col items-center justify-center gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                style={{ borderColor: "var(--rule-strong)", color: "var(--ink-muted)" }}
              >
                <Plus className="w-4 h-4 stroke-[1.4]" style={{ color: "var(--accent)" }} />
                <span className="font-mono-tech text-[9.5px] tracking-[0.1em]">
                  ADD WALLET
                </span>
              </button>
            </div>
          </div>

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div
              className="border rounded-[3px] p-4"
              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
            >
              <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
                <span>EXPENSES · 支出</span>
                <TrendingDown className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              </div>
              <div className="font-mono-tech text-[22px] font-light mt-1.5 tabular-nums" style={{ color: "var(--ink-primary)" }}>
                {formatLedgerMoney(totalExpense, displayCurrency)}
              </div>
              <div className="font-mono-tech text-[9.5px] mt-1" style={{ color: "var(--ink-faint)" }}>
                {monthEntries.filter((e) => e.kind === "expense").length} entries
              </div>
            </div>

            <div
              className="border rounded-[3px] p-4"
              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
            >
              <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
                <span>INCOME · 収入</span>
                <TrendingUp className="w-3.5 h-3.5" style={{ color: "var(--ink-secondary)" }} />
              </div>
              <div className="font-mono-tech text-[22px] font-light mt-1.5 tabular-nums" style={{ color: "var(--ink-primary)" }}>
                {formatLedgerMoney(totalIncome, displayCurrency)}
              </div>
              <div className="font-mono-tech text-[9.5px] mt-1" style={{ color: "var(--ink-faint)" }}>
                {monthEntries.filter((e) => e.kind === "income").length} entries
              </div>
            </div>

            <div
              className="border rounded-[3px] p-4"
              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
            >
              <div className="font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
                PERIOD NET · 収支
              </div>
              <div
                className="font-mono-tech text-[22px] font-light mt-1.5 tabular-nums"
                style={{ color: netBalance < 0 ? "var(--accent)" : "var(--ink-primary)" }}
              >
                {netBalance >= 0 ? "+" : ""}
                {formatLedgerMoney(netBalance, displayCurrency)}
              </div>
              <div className="font-mono-tech text-[9.5px] mt-1" style={{ color: "var(--ink-faint)" }}>
                {totalIncome > 0
                  ? `${Math.round(((totalIncome - totalExpense) / totalIncome) * 100)}% savings rate`
                  : "Normalized to " + displayCurrency}
              </div>
            </div>

            <div
              className="border rounded-[3px] p-4"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor:
                  totalBudgetPct !== null && totalBudgetPct >= 100
                    ? "var(--accent)"
                    : "var(--rule)",
              }}
            >
              <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
                <span>MONTHLY BUDGET</span>
                <button
                  type="button"
                  onClick={() => setBudgetModalOpen(true)}
                  className="hover:underline cursor-pointer"
                  style={{ color: "var(--accent)" }}
                >
                  EDIT
                </button>
              </div>
              {totalBudget ? (
                <>
                  <div className="font-mono-tech text-[22px] font-light mt-1.5 tabular-nums" style={{ color: "var(--ink-primary)" }}>
                    {totalBudgetPct}%
                  </div>
                  <div className="mt-1.5 space-y-1">
                    <div className="h-[3px] w-full" style={{ backgroundColor: "var(--rule)" }}>
                      <div
                        className="h-full"
                        style={{
                          width: `${Math.min(100, totalBudgetPct ?? 0)}%`,
                          backgroundColor: "var(--accent)",
                        }}
                      />
                    </div>
                    <div className="font-mono-tech text-[9px] truncate" style={{ color: "var(--ink-faint)" }}>
                      Cap {formatLedgerMoney(totalBudget, displayCurrency)}
                    </div>
                  </div>
                </>
              ) : (
                <div className="mt-2">
                  <div className="text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
                    No monthly cap set
                  </div>
                  <button
                    type="button"
                    onClick={() => setBudgetModalOpen(true)}
                    className="mt-1 font-mono-tech text-[10px] hover:underline cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    + Set Budget Cap
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Analytics Row: Category Breakdown + 6-Month Cashflow */}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4">
            <div
              className="border rounded-[3px] p-4 space-y-3"
              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
            >
              <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
                <span>SPENDING BY CATEGORY</span>
                <span>{formatMonthLabel(month).toUpperCase()}</span>
              </div>
              {categoryStats.length === 0 ? (
                <div className="py-6 text-center text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
                  No expenses logged for this period yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {categoryStats.slice(0, 6).map((c) => {
                    const overBudget = c.budget !== null && c.value > c.budget;
                    const barPct =
                      c.budget && c.budget > 0
                        ? Math.min(100, Math.round((c.value / c.budget) * 100))
                        : Math.max(4, c.sharePct);
                    return (
                      <div key={c.name} className="space-y-1">
                        <div className="flex items-center justify-between text-[11.5px]">
                          <button
                            type="button"
                            onClick={() =>
                              setCategoryFilter((prev) => (prev === c.name ? "all" : c.name))
                            }
                            className="hover:underline cursor-pointer truncate"
                            style={{
                              color:
                                categoryFilter === c.name
                                  ? "var(--accent)"
                                  : "var(--ink-primary)",
                            }}
                          >
                            {c.name}
                          </button>
                          <div className="font-mono-tech text-[10.5px] tabular-nums flex items-center gap-2 shrink-0">
                            <span style={{ color: overBudget ? "var(--accent)" : "var(--ink-primary)" }}>
                              {formatLedgerMoney(c.value, displayCurrency)}
                            </span>
                            {c.budget !== null ? (
                              <span className="text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
                                / {formatLedgerMoney(c.budget, displayCurrency)}
                              </span>
                            ) : (
                              <span className="text-[9.5px] w-8 text-right" style={{ color: "var(--ink-faint)" }}>
                                {c.sharePct}%
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="h-[4px] w-full rounded-[1px]" style={{ backgroundColor: "var(--rule)" }}>
                          <div
                            className="h-full rounded-[1px]"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor: overBudget ? "var(--accent)" : "var(--ink-secondary)",
                              opacity: overBudget ? 1 : 0.72,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div
              className="border rounded-[3px] p-4 flex flex-col justify-between"
              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
            >
              <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
                <span>6-MONTH CASHFLOW</span>
                <span className="flex items-center gap-2">
                  <span style={{ color: "var(--ink-secondary)" }}>■ IN</span>
                  <span style={{ color: "var(--accent)" }}>■ OUT</span>
                </span>
              </div>
              <div className="h-[136px] flex items-end gap-3 pt-4">
                {monthlyTrend.map((m) => {
                  const inH = m.income > 0 ? Math.max(6, Math.round((m.income / maxTrend) * 100)) : 2;
                  const outH = m.expense > 0 ? Math.max(6, Math.round((m.expense / maxTrend) * 100)) : 2;
                  const active = m.ym === month;
                  return (
                    <button
                      key={m.ym}
                      type="button"
                      onClick={() => setMonth(m.ym)}
                      className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 cursor-pointer"
                      title={`${m.ym}\nIn: ${formatLedgerMoney(m.income, displayCurrency)}\nOut: ${formatLedgerMoney(m.expense, displayCurrency)}`}
                    >
                      <div className="w-full flex-1 flex items-end justify-center gap-1">
                        <div
                          className="w-[42%] rounded-t-[1px] transition-all"
                          style={{
                            height: `${inH}%`,
                            backgroundColor: "var(--ink-secondary)",
                            opacity: active ? 0.9 : 0.45,
                          }}
                        />
                        <div
                          className="w-[42%] rounded-t-[1px] transition-all"
                          style={{
                            height: `${outH}%`,
                            backgroundColor: "var(--accent)",
                            opacity: active ? 1 : 0.65,
                          }}
                        />
                      </div>
                      <span
                        className="font-mono-tech text-[9px]"
                        style={{ color: active ? "var(--accent)" : "var(--ink-faint)" }}
                      >
                        {m.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Inline Quick-Add Strip (Wallet Required!) */}
          <form
            onSubmit={(e) => void handleQuickAdd(e)}
            className="border rounded-[3px] p-2.5 flex flex-wrap items-center gap-2"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule-strong)" }}
          >
            <button
              type="button"
              onClick={cycleQuickKind}
              className="h-8 px-2.5 border rounded-[2px] font-mono-tech text-[10px] cursor-pointer shrink-0 min-w-[94px]"
              style={{
                borderColor: qKind === "expense" ? "var(--accent)" : "var(--rule-strong)",
                color: qKind === "expense" ? "var(--accent)" : "var(--ink-primary)",
              }}
              title="Click to switch: Expense / Income / Transfer"
            >
              {qKind === "expense"
                ? "− EXPENSE"
                : qKind === "income"
                ? "+ INCOME"
                : "⇄ TRANSFER"}
            </button>

            {/* Wallet Dropdown (required) */}
            <select
              value={qWalletId}
              onChange={(e) => {
                const nextId = e.target.value;
                setQWalletId(nextId);
                const w = activeWallets.find((it) => it.id === nextId);
                if (w && (w.currency === "USD" || w.currency === "JPY" || w.currency === "IDR")) {
                  setQCurrency(w.currency);
                }
              }}
              className="h-8 px-2 border rounded-[2px] text-[11px] outline-none max-w-[150px]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: !qWalletId ? "var(--accent)" : "var(--rule)",
                color: "var(--ink-primary)",
              }}
              title="Wallet"
            >
              {activeWallets.length === 0 && <option value="">No Wallet</option>}
              {activeWallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.currency})
                </option>
              ))}
            </select>

            {qKind === "transfer" && (
              <>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent)" }} />
                <select
                  value={qTransferToId}
                  onChange={(e) => setQTransferToId(e.target.value)}
                  className="h-8 px-2 border rounded-[2px] text-[11px] outline-none max-w-[150px]"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--rule)",
                    color: "var(--ink-primary)",
                  }}
                  title="Destination Wallet"
                >
                  {activeWallets
                    .filter((w) => w.id !== qWalletId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.currency})
                      </option>
                    ))}
                </select>
              </>
            )}

            <input
              value={qTitle}
              onChange={(e) => setQTitle(e.target.value)}
              placeholder={
                qKind === "transfer"
                  ? "Transfer note (optional)…"
                  : "Quick log title (e.g. Coffee, Top-up, Client Payment)…"
              }
              className="flex-1 min-w-[160px] h-8 px-2.5 border rounded-[2px] bg-transparent text-[12px] outline-none"
              style={{ borderColor: "var(--rule)", color: "var(--ink-primary)" }}
            />

            <input
              type="number"
              step="any"
              min="0"
              value={qAmount}
              onChange={(e) => setQAmount(e.target.value)}
              placeholder="Amount"
              className="w-[106px] h-8 px-2.5 border rounded-[2px] bg-transparent font-mono-tech text-[12px] text-right outline-none"
              style={{ borderColor: "var(--rule)", color: "var(--ink-primary)" }}
            />

            <select
              value={qCurrency}
              onChange={(e) => setQCurrency(e.target.value as ExpenseCurrency)}
              className="h-8 px-2 border rounded-[2px] font-mono-tech text-[10.5px] outline-none"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--rule)",
                color: "var(--ink-primary)",
              }}
            >
              <option value="IDR">IDR</option>
              <option value="USD">USD</option>
              <option value="JPY">JPY</option>
            </select>

            {qKind !== "transfer" && (
              <select
                value={qCategory}
                onChange={(e) => setQCategory(e.target.value)}
                className="h-8 px-2 border rounded-[2px] text-[11px] outline-none max-w-[146px]"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--rule)",
                  color: "var(--ink-primary)",
                }}
              >
                {(qKind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}

            <button
              type="submit"
              className="h-8 px-3 rounded-[2px] font-mono-tech text-[10px] cursor-pointer shrink-0"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
            >
              ADD
            </button>
          </form>

          {/* Transactions Ledger Table */}
          <div
            className="border rounded-[3px] overflow-hidden"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
          >
            {/* Table Filter Toolbar */}
            <div
              className="px-3.5 py-2 border-b flex flex-wrap items-center gap-2"
              style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-canvas)" }}
            >
              <div className="flex items-center gap-1.5 flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5" style={{ color: "var(--ink-faint)" }} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter title, wallet, vendor, tag, note…"
                  className="flex-1 bg-transparent text-[11.5px] outline-none"
                  style={{ color: "var(--ink-primary)" }}
                />
              </div>

              <select
                value={walletFilter}
                onChange={(e) => setWalletFilter(e.target.value)}
                className="h-7 px-2 border rounded-[2px] font-mono-tech text-[10px] outline-none"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: walletFilter !== "all" ? "var(--accent)" : "var(--rule)",
                  color: walletFilter !== "all" ? "var(--accent)" : "var(--ink-secondary)",
                }}
              >
                <option value="all">All Wallets</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.currency})
                  </option>
                ))}
              </select>

              <select
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value as "all" | ExpenseKind)}
                className="h-7 px-2 border rounded-[2px] font-mono-tech text-[10px] outline-none"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                  color: "var(--ink-secondary)",
                }}
              >
                <option value="all">All Types</option>
                <option value="expense">Expenses Only</option>
                <option value="income">Income Only</option>
                <option value="transfer">Transfers Only</option>
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-7 px-2 border rounded-[2px] font-mono-tech text-[10px] outline-none"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                  color: "var(--ink-secondary)",
                }}
              >
                <option value="all">All Categories</option>
                {[...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES, "Transfer"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
                {visibleEntries.length} ROWS
              </span>
            </div>

            {visibleEntries.length === 0 ? (
              <div className="py-12 text-center space-y-1.5">
                <Receipt className="w-5 h-5 mx-auto stroke-[1.2]" style={{ color: "var(--ink-faint)" }} />
                <div className="text-[12.5px] font-light" style={{ color: "var(--ink-muted)" }}>
                  No ledger entries match the current view.
                </div>
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: "var(--rule)" }}>
                {visibleEntries.map((entry) => {
                  const srcWallet = walletMap.get(entry.walletId);
                  const dstWallet = entry.transferToWalletId
                    ? walletMap.get(entry.transferToWalletId)
                    : undefined;
                  const normalized = convertLedgerAmount(
                    entry.amount,
                    entry.currency,
                    displayCurrency,
                    fxRates
                  );
                  const showConverted = entry.currency.toUpperCase() !== displayCurrency;

                  return (
                    <div
                      key={entry.id}
                      className="px-3.5 py-2.5 flex items-center gap-3 hover:bg-[var(--bg-hover)] group"
                    >
                      <span
                        className="font-mono-tech text-[10.5px] tabular-nums w-[82px] shrink-0"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {entry.date}
                      </span>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[12.5px] font-medium truncate" style={{ color: "var(--ink-primary)" }}>
                            {entry.title}
                          </span>
                          {/* Wallet Pill */}
                          <span
                            className="inline-flex items-center gap-1 font-mono-tech text-[9px] px-1.5 py-[1px] border rounded-[2px] shrink-0"
                            style={{
                              borderColor: "var(--rule-strong)",
                              backgroundColor: "var(--bg-canvas)",
                              color: "var(--ink-secondary)",
                            }}
                          >
                            {entry.kind === "transfer" ? (
                              <>
                                <ArrowRightLeft className="w-2.5 h-2.5" style={{ color: "var(--accent)" }} />
                                <span>
                                  {srcWallet?.name ?? "Wallet"} → {dstWallet?.name ?? "Wallet"}
                                </span>
                              </>
                            ) : (
                              <>
                                <WalletTypeIcon
                                  type={srcWallet?.walletType ?? "other"}
                                  className="w-2.5 h-2.5"
                                />
                                <span>{srcWallet?.name ?? entry.paymentMethod ?? "Unassigned"}</span>
                              </>
                            )}
                          </span>
                          {entry.vendor && (
                            <span className="text-[11px] truncate" style={{ color: "var(--ink-muted)" }}>
                              · {entry.vendor}
                            </span>
                          )}
                          {entry.recurring && entry.recurring !== "none" && (
                            <span
                              className="inline-flex items-center gap-0.5 font-mono-tech text-[8.5px] uppercase px-1 py-[0.5px] border rounded-[2px] shrink-0"
                              style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                            >
                              <Repeat className="w-2.5 h-2.5" />
                              {entry.recurring}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
                          <span>{entry.category}</span>
                          <span>
                            · {entry.workspaceId ? wsNameMap.get(entry.workspaceId) || "Workspace" : "Personal"}
                          </span>
                          {entry.tags.map((tg) => (
                            <span
                              key={tg}
                              className="px-1 rounded-[2px]"
                              style={{ backgroundColor: "var(--bg-active)", color: "var(--ink-muted)" }}
                            >
                              #{tg}
                            </span>
                          ))}
                        </div>
                      </div>

                      {entry.receiptPath && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenReceiptPath(entry.receiptPath, entry.receiptWorkspaceId || undefined)
                          }
                          className="h-6 px-2 border rounded-[2px] flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-active)] cursor-pointer shrink-0"
                          style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
                          title={`Open receipt: ${entry.receiptPath}`}
                        >
                          <Paperclip className="w-3 h-3" />
                          <span>RECEIPT</span>
                        </button>
                      )}

                      <div className="text-right shrink-0 min-w-[116px]">
                        <div
                          className="font-mono-tech text-[12px] tabular-nums"
                          style={{
                            color:
                              entry.kind === "transfer"
                                ? "var(--ink-secondary)"
                                : entry.kind === "income"
                                ? "var(--ink-primary)"
                                : "var(--accent)",
                          }}
                        >
                          {entry.kind === "transfer"
                            ? "⇄ "
                            : entry.kind === "income"
                            ? "+"
                            : "-"}
                          {formatLedgerMoney(entry.amount, entry.currency)}
                        </div>
                        {showConverted && (
                          <div className="font-mono-tech text-[9.5px] tabular-nums" style={{ color: "var(--ink-faint)" }}>
                            ≈ {formatLedgerMoney(normalized, displayCurrency)}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEntry(entry);
                            setFormOpen(true);
                          }}
                          className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                          style={{ color: "var(--ink-muted)" }}
                          title="Edit"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void deleteExpense(entry.id).then(() => {
                              showToast("Deleted");
                              return reloadAll();
                            })
                          }
                          className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                          style={{ color: "var(--ink-faint)" }}
                          title="Delete"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Transaction Modal */}
      {formOpen && (
        <ExpenseFormModal
          t={t}
          workspaces={workspaces}
          wallets={wallets}
          defaultWorkspaceId={scope === "workspace" ? activeWorkspaceId : ""}
          defaultWalletId={walletFilter !== "all" ? walletFilter : qWalletId}
          defaultCurrency={displayCurrency}
          initialEntry={editingEntry}
          onClose={() => {
            setFormOpen(false);
            setEditingEntry(null);
          }}
          onCreateWallet={async (input) => {
            const created = await createExpenseWallet(input);
            await reloadAll();
            showToast(`Wallet "${created.name}" added`);
            return created;
          }}
          onSave={handleSaveEntry}
        />
      )}

      {/* Wallet Manager Modal */}
      {walletModalOpen && (
        <WalletManagerModal
          wallets={wallets}
          balances={walletBalances}
          defaultCurrency={displayCurrency}
          onClose={() => setWalletModalOpen(false)}
          onCreate={async (input) => {
            await createExpenseWallet(input);
            showToast(`Wallet "${input.name}" created`);
            await reloadAll();
          }}
          onUpdate={async (id, input) => {
            await updateExpenseWallet(id, input);
            showToast("Wallet updated");
            await reloadAll();
          }}
          onDelete={async (id) => {
            await deleteExpenseWallet(id);
            if (walletFilter === id) setWalletFilter("all");
            showToast("Wallet deleted");
            await reloadAll();
          }}
        />
      )}

      {/* Budgets Modal */}
      {budgetModalOpen && (
        <BudgetModal
          scope={resolvedScopeKey}
          month={month}
          displayCurrency={displayCurrency}
          budgets={budgets}
          onClose={() => setBudgetModalOpen(false)}
          onSaveBudget={async (input) => {
            await upsertExpenseBudget(input);
            showToast("Budget saved");
            await reloadAll();
          }}
          onDeleteBudget={async (id) => {
            await deleteExpenseBudget(id);
            showToast("Budget removed");
            await reloadAll();
          }}
        />
      )}
    </div>
  );
}
