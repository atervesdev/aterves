import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import { savePreference } from "../preferences/api";

export type ExpenseKind = "expense" | "income" | "transfer";
export type ExpenseCurrency = "USD" | "JPY" | "IDR";
export type ExpenseRecurring = "none" | "weekly" | "monthly" | "yearly";
export type WalletType = "cash" | "ewallet" | "bank" | "card" | "crypto" | "other";

export interface ExpenseWallet {
  id: string;
  name: string;
  walletType: WalletType | string;
  currency: string;
  initialBalance: number;
  note: string;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WalletInput {
  name: string;
  walletType: WalletType | string;
  currency: string;
  initialBalance?: number;
  note?: string;
  archived?: boolean;
}

export interface ExpenseEntry {
  id: string;
  workspaceId: string;
  walletId: string;
  transferToWalletId: string;
  kind: ExpenseKind;
  amount: number;
  currency: string;
  category: string;
  title: string;
  vendor: string;
  date: string; // YYYY-MM-DD
  paymentMethod: string;
  recurring: ExpenseRecurring | string;
  tags: string[];
  note: string;
  receiptPath: string;
  receiptWorkspaceId: string;
  createdAt: number;
  updatedAt: number;
}

export interface ExpenseInput {
  workspaceId?: string;
  walletId: string;
  transferToWalletId?: string;
  kind: ExpenseKind;
  amount: number;
  currency: string;
  category: string;
  title: string;
  vendor?: string;
  date: string;
  paymentMethod?: string;
  recurring?: string;
  tags?: string[];
  note?: string;
  receiptPath?: string;
  receiptWorkspaceId?: string;
}

export interface ExpenseBudget {
  id: string;
  scope: string; // "all" | "__personal__" | workspaceId
  month: string; // "default" | "YYYY-MM"
  category: string; // "__total__" | category name
  amount: number;
  currency: string;
  updatedAt: number;
}

export interface UpsertBudgetInput {
  scope: string;
  month: string;
  category: string;
  amount: number;
  currency: string;
}

export const WALLET_TYPES: { id: WalletType; label: string; jp: string }[] = [
  { id: "cash", label: "Cash", jp: "現金" },
  { id: "ewallet", label: "E-Wallet", jp: "電子財布" },
  { id: "bank", label: "Bank", jp: "銀行" },
  { id: "card", label: "Card", jp: "カード" },
  { id: "crypto", label: "Crypto", jp: "暗号資産" },
  { id: "other", label: "Other", jp: "その他" },
];

export const WALLET_QUICK_PRESETS: { name: string; walletType: WalletType; currency: ExpenseCurrency }[] = [
  { name: "Cash", walletType: "cash", currency: "IDR" },
  { name: "GoPay", walletType: "ewallet", currency: "IDR" },
  { name: "OVO", walletType: "ewallet", currency: "IDR" },
  { name: "DANA", walletType: "ewallet", currency: "IDR" },
  { name: "BCA Bank", walletType: "bank", currency: "IDR" },
  { name: "Mandiri", walletType: "bank", currency: "IDR" },
  { name: "Suica / Pasmo", walletType: "ewallet", currency: "JPY" },
  { name: "PayPay", walletType: "ewallet", currency: "JPY" },
  { name: "Wise USD", walletType: "bank", currency: "USD" },
  { name: "Credit Card", walletType: "card", currency: "USD" },
];

export const EXPENSE_CATEGORIES = [
  "Software & SaaS",
  "Cloud & Hosting",
  "Hardware & Gear",
  "Food & Coffee",
  "Transport",
  "Studio & Rent",
  "Utilities",
  "Subscriptions",
  "Marketing",
  "Health",
  "Entertainment",
  "Other",
] as const;

export const INCOME_CATEGORIES = [
  "Client / Freelance",
  "Salary",
  "Product Sales",
  "Royalties",
  "Refund",
  "Other Income",
] as const;

const LS_WALLETS = "atelier:expenses:wallets:v1";
const LS_WALLETS_SEEDED = "atelier:expenses:wallets:seeded:v1";
const LS_EXPENSES = "atelier:expenses:items:v1";
const LS_BUDGETS = "atelier:expenses:budgets:v1";
const LS_DISPLAY_CURRENCY = "atelier:expenses:currency:v1";
const PREF_DISPLAY_CURRENCY = "expensesDisplayCurrency";

let cachedDisplayCurrency: ExpenseCurrency | null = null;
const displayCurrencyListeners = new Set<(currency: ExpenseCurrency) => void>();

function parseExpenseCurrency(raw?: string | null): ExpenseCurrency | null {
  return raw === "USD" || raw === "JPY" || raw === "IDR" ? raw : null;
}

export function loadExpenseDisplayCurrency(): ExpenseCurrency {
  if (cachedDisplayCurrency) return cachedDisplayCurrency;
  if (!isTauriRuntime()) {
    try {
      const saved = parseExpenseCurrency(window.localStorage.getItem(LS_DISPLAY_CURRENCY));
      if (saved) {
        cachedDisplayCurrency = saved;
        return saved;
      }
    } catch {
      // ignore
    }
  }
  return "IDR";
}

export function saveExpenseDisplayCurrency(next: ExpenseCurrency): void {
  cachedDisplayCurrency = next;
  displayCurrencyListeners.forEach((fn) => fn(next));
  if (isTauriRuntime()) {
    void savePreference(PREF_DISPLAY_CURRENCY, next);
    return;
  }
  try {
    window.localStorage.setItem(LS_DISPLAY_CURRENCY, next);
  } catch {
    // ignore
  }
}

export function subscribeExpenseDisplayCurrency(
  listener: (currency: ExpenseCurrency) => void
): () => void {
  displayCurrencyListeners.add(listener);
  return () => {
    displayCurrencyListeners.delete(listener);
  };
}

export function hydrateExpensePrefsFromPreferences(
  prefs: Record<string, string>
): void {
  const fromDb = parseExpenseCurrency(prefs[PREF_DISPLAY_CURRENCY]);
  if (fromDb) {
    cachedDisplayCurrency = fromDb;
    displayCurrencyListeners.forEach((fn) => fn(fromDb));
    return;
  }
  if (typeof window === "undefined") return;
  try {
    const legacy = parseExpenseCurrency(window.localStorage.getItem(LS_DISPLAY_CURRENCY));
    if (legacy) {
      cachedDisplayCurrency = legacy;
      displayCurrencyListeners.forEach((fn) => fn(legacy));
      if (isTauriRuntime()) {
        void savePreference(PREF_DISPLAY_CURRENCY, legacy);
        window.localStorage.removeItem(LS_DISPLAY_CURRENCY);
      }
    }
  } catch {
    // ignore
  }
}

function loadLocalWallets(): ExpenseWallet[] {
  try {
    const raw = window.localStorage.getItem(LS_WALLETS);
    if (raw) return JSON.parse(raw) as ExpenseWallet[];
    if (window.localStorage.getItem(LS_WALLETS_SEEDED) === "true") return [];
    const now = Math.floor(Date.now() / 1000);
    const defaults: ExpenseWallet[] = [
      {
        id: "wal-cash",
        name: "Cash",
        walletType: "cash",
        currency: "IDR",
        initialBalance: 0,
        note: "Physical cash",
        archived: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "wal-gopay",
        name: "GoPay",
        walletType: "ewallet",
        currency: "IDR",
        initialBalance: 0,
        note: "GoPay e-wallet",
        archived: false,
        createdAt: now + 1,
        updatedAt: now + 1,
      },
      {
        id: "wal-bank",
        name: "Bank",
        walletType: "bank",
        currency: "IDR",
        initialBalance: 0,
        note: "Primary bank account",
        archived: false,
        createdAt: now + 2,
        updatedAt: now + 2,
      },
    ];
    window.localStorage.setItem(LS_WALLETS, JSON.stringify(defaults));
    window.localStorage.setItem(LS_WALLETS_SEEDED, "true");
    return defaults;
  } catch {
    return [];
  }
}

function saveLocalWallets(items: ExpenseWallet[]): void {
  try {
    window.localStorage.setItem(LS_WALLETS, JSON.stringify(items));
    window.localStorage.setItem(LS_WALLETS_SEEDED, "true");
  } catch {
    // ignore
  }
}

function loadLocalExpenses(): ExpenseEntry[] {
  try {
    const raw = window.localStorage.getItem(LS_EXPENSES);
    return raw ? (JSON.parse(raw) as ExpenseEntry[]) : [];
  } catch {
    return [];
  }
}

function saveLocalExpenses(items: ExpenseEntry[]): void {
  try {
    window.localStorage.setItem(LS_EXPENSES, JSON.stringify(items));
  } catch {
    // ignore
  }
}

function loadLocalBudgets(): ExpenseBudget[] {
  try {
    const raw = window.localStorage.getItem(LS_BUDGETS);
    return raw ? (JSON.parse(raw) as ExpenseBudget[]) : [];
  } catch {
    return [];
  }
}

function saveLocalBudgets(items: ExpenseBudget[]): void {
  try {
    window.localStorage.setItem(LS_BUDGETS, JSON.stringify(items));
  } catch {
    // ignore
  }
}

// ─── Wallet IPC Wrappers ────────────────────────────────────────────────────

export async function listExpenseWallets(): Promise<ExpenseWallet[]> {
  if (!isTauriRuntime()) return loadLocalWallets();
  return tauriInvoke<ExpenseWallet[]>("list_expense_wallets");
}

export async function createExpenseWallet(input: WalletInput): Promise<ExpenseWallet> {
  if (!isTauriRuntime()) {
    const now = Math.floor(Date.now() / 1000);
    const created: ExpenseWallet = {
      id: `wal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name: input.name.trim(),
      walletType: input.walletType || "other",
      currency: (input.currency || "IDR").toUpperCase(),
      initialBalance: input.initialBalance ?? 0,
      note: input.note?.trim() ?? "",
      archived: Boolean(input.archived),
      createdAt: now,
      updatedAt: now,
    };
    saveLocalWallets([...loadLocalWallets(), created]);
    return created;
  }
  return tauriInvoke<ExpenseWallet>("create_expense_wallet", { input });
}

export async function updateExpenseWallet(
  id: string,
  input: WalletInput
): Promise<ExpenseWallet> {
  if (!isTauriRuntime()) {
    const now = Math.floor(Date.now() / 1000);
    let updated: ExpenseWallet | null = null;
    const next = loadLocalWallets().map((w) => {
      if (w.id !== id) return w;
      updated = {
        ...w,
        name: input.name.trim(),
        walletType: input.walletType || w.walletType,
        currency: (input.currency || w.currency).toUpperCase(),
        initialBalance: input.initialBalance ?? w.initialBalance,
        note: input.note?.trim() ?? "",
        archived: Boolean(input.archived),
        updatedAt: now,
      };
      return updated;
    });
    saveLocalWallets(next);
    if (!updated) throw new Error("Wallet not found");
    return updated;
  }
  return tauriInvoke<ExpenseWallet>("update_expense_wallet", { id, input });
}

export async function deleteExpenseWallet(id: string): Promise<void> {
  if (!isTauriRuntime()) {
    const linked = loadLocalExpenses().filter(
      (e) => e.walletId === id || e.transferToWalletId === id
    ).length;
    if (linked > 0) {
      throw new Error(
        `Cannot delete wallet with ${linked} linked transaction(s). Archive it or reassign transactions first.`
      );
    }
    saveLocalWallets(loadLocalWallets().filter((w) => w.id !== id));
    return;
  }
  await tauriInvoke<void>("delete_expense_wallet", { id });
}

// ─── Expense IPC Wrappers ───────────────────────────────────────────────────

export async function listExpenses(
  workspaceId?: string,
  month?: string
): Promise<ExpenseEntry[]> {
  if (!isTauriRuntime()) {
    return loadLocalExpenses().filter((e) => {
      if (workspaceId === "__personal__" && e.workspaceId !== "") return false;
      if (
        workspaceId &&
        workspaceId !== "all" &&
        workspaceId !== "__personal__" &&
        e.workspaceId !== workspaceId
      ) {
        return false;
      }
      if (month && month !== "all" && !e.date.startsWith(month)) return false;
      return true;
    });
  }
  return tauriInvoke<ExpenseEntry[]>("list_expenses", {
    workspaceId: workspaceId ?? null,
    month: month ?? null,
  });
}

export async function createExpense(input: ExpenseInput): Promise<ExpenseEntry> {
  if (!input.walletId?.trim()) {
    throw new Error("A wallet must be selected for every transaction.");
  }
  if (!isTauriRuntime()) {
    const now = Math.floor(Date.now() / 1000);
    const created: ExpenseEntry = {
      id: `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      workspaceId: input.workspaceId ?? "",
      walletId: input.walletId,
      transferToWalletId: input.kind === "transfer" ? input.transferToWalletId ?? "" : "",
      kind: input.kind,
      amount: input.amount,
      currency: input.currency.toUpperCase() || "IDR",
      category: input.kind === "transfer" ? "Transfer" : input.category || "Other",
      title: input.title,
      vendor: input.vendor ?? "",
      date: input.date,
      paymentMethod: input.paymentMethod ?? "Wallet",
      recurring: input.recurring ?? "none",
      tags: input.tags ?? [],
      note: input.note ?? "",
      receiptPath: input.receiptPath ?? "",
      receiptWorkspaceId: input.receiptWorkspaceId ?? "",
      createdAt: now,
      updatedAt: now,
    };
    saveLocalExpenses([created, ...loadLocalExpenses()]);
    return created;
  }
  return tauriInvoke<ExpenseEntry>("create_expense", { input });
}

export async function updateExpense(
  id: string,
  input: ExpenseInput
): Promise<ExpenseEntry> {
  if (!input.walletId?.trim()) {
    throw new Error("A wallet must be selected for every transaction.");
  }
  if (!isTauriRuntime()) {
    const now = Math.floor(Date.now() / 1000);
    const all = loadLocalExpenses();
    let updated: ExpenseEntry | null = null;
    const next = all.map((e) => {
      if (e.id !== id) return e;
      updated = {
        ...e,
        workspaceId: input.workspaceId ?? "",
        walletId: input.walletId,
        transferToWalletId: input.kind === "transfer" ? input.transferToWalletId ?? "" : "",
        kind: input.kind,
        amount: input.amount,
        currency: input.currency.toUpperCase() || "IDR",
        category: input.kind === "transfer" ? "Transfer" : input.category || "Other",
        title: input.title,
        vendor: input.vendor ?? "",
        date: input.date,
        paymentMethod: input.paymentMethod ?? "Wallet",
        recurring: input.recurring ?? "none",
        tags: input.tags ?? [],
        note: input.note ?? "",
        receiptPath: input.receiptPath ?? "",
        receiptWorkspaceId: input.receiptWorkspaceId ?? "",
        updatedAt: now,
      };
      return updated;
    });
    saveLocalExpenses(next);
    if (!updated) throw new Error("Expense not found");
    return updated;
  }
  return tauriInvoke<ExpenseEntry>("update_expense", { id, input });
}

export async function deleteExpense(id: string): Promise<void> {
  if (!isTauriRuntime()) {
    saveLocalExpenses(loadLocalExpenses().filter((e) => e.id !== id));
    return;
  }
  await tauriInvoke<void>("delete_expense", { id });
}

export async function bulkImportExpenses(entries: ExpenseInput[]): Promise<number> {
  if (!isTauriRuntime()) {
    let added = 0;
    for (const e of entries) {
      await createExpense(e);
      added += 1;
    }
    return added;
  }
  return tauriInvoke<number>("bulk_import_expenses", { entries });
}

export async function listExpenseBudgets(): Promise<ExpenseBudget[]> {
  if (!isTauriRuntime()) return loadLocalBudgets();
  return tauriInvoke<ExpenseBudget[]>("list_expense_budgets");
}

export async function upsertExpenseBudget(
  input: UpsertBudgetInput
): Promise<ExpenseBudget> {
  if (!isTauriRuntime()) {
    const now = Math.floor(Date.now() / 1000);
    const all = loadLocalBudgets();
    const idx = all.findIndex(
      (b) =>
        b.scope === input.scope &&
        b.month === input.month &&
        b.category === input.category
    );
    const saved: ExpenseBudget = {
      id: idx >= 0 ? all[idx].id : `bud-${Date.now().toString(36)}`,
      ...input,
      updatedAt: now,
    };
    if (idx >= 0) all[idx] = saved;
    else all.push(saved);
    saveLocalBudgets(all);
    return saved;
  }
  return tauriInvoke<ExpenseBudget>("upsert_expense_budget", { input });
}

export async function deleteExpenseBudget(id: string): Promise<void> {
  if (!isTauriRuntime()) {
    saveLocalBudgets(loadLocalBudgets().filter((b) => b.id !== id));
    return;
  }
  await tauriInvoke<void>("delete_expense_budget", { id });
}

export async function exportExpensesCsvFile(
  path: string,
  csvContent: string
): Promise<void> {
  await tauriInvoke<void>("export_expenses_csv_file", { path, csvContent });
}

export async function readExpensesCsvFile(path: string): Promise<string> {
  return tauriInvoke<string>("read_expenses_csv_file", { path });
}

// ─── Currency Conversion & Wallet Balance Computation ───────────────────────

export interface FxRates {
  usd: number;
  jpy: number;
  idr: number;
}

export const DEFAULT_FX_RATES: FxRates = {
  usd: 1,
  jpy: 155,
  idr: 16200,
};

export function convertLedgerAmount(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  rates: FxRates
): number {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return amount;
  const toUsd = (val: number, cur: string) => {
    if (cur === "JPY") return val / (rates.jpy || 155);
    if (cur === "IDR") return val / (rates.idr || 16200);
    return val;
  };
  const usdVal = toUsd(amount, from);
  if (to === "JPY") return usdVal * (rates.jpy || 155);
  if (to === "IDR") return usdVal * (rates.idr || 16200);
  return usdVal;
}

export function formatLedgerMoney(amount: number, currency: string): string {
  const cur = currency.toUpperCase();
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (cur === "JPY") {
    return `${sign}¥${Math.round(abs).toLocaleString("en-US")}`;
  }
  if (cur === "IDR") {
    return `${sign}Rp ${Math.round(abs).toLocaleString("en-US")}`;
  }
  if (cur === "USD") {
    return `${sign}$${abs.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `${sign}${abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${cur}`;
}

export interface WalletBalanceSummary {
  wallet: ExpenseWallet;
  /** Balance in wallet's native currency */
  balance: number;
  /** Total inflows into this wallet (all time, native currency) */
  totalIn: number;
  /** Total outflows from this wallet (all time, native currency) */
  totalOut: number;
  /** Number of linked transactions */
  txCount: number;
}

export function computeWalletBalances(
  wallets: ExpenseWallet[],
  allEntries: ExpenseEntry[],
  rates: FxRates
): Map<string, WalletBalanceSummary> {
  const map = new Map<string, WalletBalanceSummary>();
  for (const w of wallets) {
    map.set(w.id, {
      wallet: w,
      balance: w.initialBalance,
      totalIn: 0,
      totalOut: 0,
      txCount: 0,
    });
  }

  for (const e of allEntries) {
    const src = map.get(e.walletId);
    if (src) {
      const nativeAmt = convertLedgerAmount(e.amount, e.currency, src.wallet.currency, rates);
      src.txCount += 1;
      if (e.kind === "income") {
        src.balance += nativeAmt;
        src.totalIn += nativeAmt;
      } else {
        // expense or transfer out
        src.balance -= nativeAmt;
        src.totalOut += nativeAmt;
      }
    }
    if (e.kind === "transfer" && e.transferToWalletId) {
      const dst = map.get(e.transferToWalletId);
      if (dst) {
        const nativeAmt = convertLedgerAmount(e.amount, e.currency, dst.wallet.currency, rates);
        dst.txCount += 1;
        dst.balance += nativeAmt;
        dst.totalIn += nativeAmt;
      }
    }
  }

  return map;
}

// ─── CSV Serialization & Parsing ────────────────────────────────────────────

function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeExpensesToCsv(
  entries: ExpenseEntry[],
  wallets: ExpenseWallet[] = []
): string {
  const wMap = new Map(wallets.map((w) => [w.id, w.name]));
  const headers = [
    "date",
    "kind",
    "wallet",
    "transferToWallet",
    "title",
    "vendor",
    "category",
    "amount",
    "currency",
    "recurring",
    "tags",
    "note",
    "receiptPath",
  ];
  const lines = [headers.join(",")];
  for (const e of entries) {
    lines.push(
      [
        e.date,
        e.kind,
        wMap.get(e.walletId) ?? e.walletId,
        e.transferToWalletId ? wMap.get(e.transferToWalletId) ?? e.transferToWalletId : "",
        e.title,
        e.vendor,
        e.category,
        String(e.amount),
        e.currency,
        e.recurring,
        e.tags.join(";"),
        e.note,
        e.receiptPath,
      ]
        .map(csvEscape)
        .join(",")
    );
  }
  return lines.join("\n");
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

export function parseExpensesFromCsv(
  csvText: string,
  wallets: ExpenseWallet[],
  defaultWalletId: string,
  defaultWorkspaceId = "",
  defaultCurrency: ExpenseCurrency = "IDR"
): ExpenseInput[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) =>
    header.findIndex((h) => names.some((n) => h === n || h.includes(n)));

  const dateIdx = col("date", "time", "day");
  const titleIdx = col("title", "description", "memo", "name", "item");
  const amountIdx = col("amount", "price", "total", "value");
  const kindIdx = col("kind", "type");
  const walletIdx = col("wallet", "account", "payment", "method");
  const transferToIdx = col("transferto", "destination", "to_wallet");
  const vendorIdx = col("vendor", "merchant", "payee");
  const catIdx = col("category", "cat");
  const curIdx = col("currency", "curr", "ccy");
  const recIdx = col("recurring", "repeat");
  const tagsIdx = col("tags", "tag");
  const noteIdx = col("note", "notes");
  const receiptIdx = col("receipt");

  const resolveWalletId = (raw: string): string => {
    const clean = raw.trim().toLowerCase();
    if (!clean) return defaultWalletId;
    const match = wallets.find(
      (w) => w.id.toLowerCase() === clean || w.name.toLowerCase() === clean
    );
    return match ? match.id : defaultWalletId;
  };

  const today = new Date().toISOString().slice(0, 10);
  const out: ExpenseInput[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const rawAmt = amountIdx >= 0 ? r[amountIdx] ?? "" : "";
    const parsedAmt = Number(rawAmt.replace(/[^0-9.-]/g, ""));
    if (!Number.isFinite(parsedAmt) || parsedAmt === 0) continue;

    const rawKind = (kindIdx >= 0 ? r[kindIdx] ?? "" : "").trim().toLowerCase();
    const kind: ExpenseKind =
      rawKind === "transfer"
        ? "transfer"
        : rawKind === "income" ||
          rawKind === "credit" ||
          (rawKind === "" && parsedAmt > 0 && rawAmt.trim().startsWith("+"))
        ? "income"
        : "expense";

    const rawDate = (dateIdx >= 0 ? r[dateIdx] ?? "" : "").trim();
    const dateMatch = rawDate.match(/\d{4}-\d{2}-\d{2}/);
    const date = dateMatch ? dateMatch[0] : today;

    const title =
      (titleIdx >= 0 ? r[titleIdx] : "")?.trim() ||
      (vendorIdx >= 0 ? r[vendorIdx] : "")?.trim() ||
      `Imported Entry #${i}`;

    const walletId = resolveWalletId(walletIdx >= 0 ? r[walletIdx] ?? "" : "");
    if (!walletId) continue;

    const transferToWalletId =
      kind === "transfer" && transferToIdx >= 0
        ? resolveWalletId(r[transferToIdx] ?? "")
        : "";

    const currency =
      (curIdx >= 0 ? r[curIdx] : "")?.trim().toUpperCase().slice(0, 3) || defaultCurrency;

    out.push({
      workspaceId: defaultWorkspaceId,
      walletId,
      transferToWalletId,
      kind,
      amount: Math.abs(parsedAmt),
      currency,
      category:
        kind === "transfer"
          ? "Transfer"
          : (catIdx >= 0 ? r[catIdx] : "")?.trim() ||
            (kind === "income" ? "Other Income" : "Other"),
      title,
      vendor: (vendorIdx >= 0 ? r[vendorIdx] : "")?.trim() || "",
      date,
      recurring: (recIdx >= 0 ? r[recIdx] : "")?.trim() || "none",
      tags: (tagsIdx >= 0 ? r[tagsIdx] : "")
        ?.split(/[;,]/)
        .map((s) => s.trim())
        .filter(Boolean),
      note: (noteIdx >= 0 ? r[noteIdx] : "")?.trim() || "",
      receiptPath: (receiptIdx >= 0 ? r[receiptIdx] : "")?.trim() || "",
    });
  }

  return out;
}
