import { useEffect, useState } from "react";
import type { AtelierModule, ModuleRuntimeContext, WorkspaceItem } from "../../core/types";
import {
  createExpense,
  createExpenseWallet,
  listExpenseWallets,
  type ExpenseWallet,
} from "./api";
import { ExpenseFormModal } from "./ExpenseModal";
import { ExpensesPane } from "./ExpensesPane";

export { ExpensesPane };

export const LOG_RECEIPT_EXPENSE_MODAL_ID = "expenses:log-receipt";

function LogReceiptModalHost({
  ctx,
  item,
}: {
  ctx: ModuleRuntimeContext;
  item: WorkspaceItem;
}) {
  const [wallets, setWallets] = useState<ExpenseWallet[]>([]);

  useEffect(() => {
    void listExpenseWallets().then(setWallets).catch(console.error);
  }, []);

  const cleanTitle = item.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");

  return (
    <ExpenseFormModal
      t={ctx.t}
      workspaces={ctx.workspaces}
      wallets={wallets}
      defaultWorkspaceId={ctx.activeWorkspace?.id ?? ""}
      prefillReceipt={{
        path: item.path,
        workspaceId: ctx.activeWorkspace?.id ?? "",
        title: cleanTitle,
      }}
      onClose={ctx.closeModal}
      onCreateWallet={async (input) => {
        const created = await createExpenseWallet(input);
        setWallets((prev) => [...prev, created]);
        ctx.notifyExpensesChanged();
        return created;
      }}
      onSave={async (input) => {
        await createExpense(input);
        ctx.notifyExpensesChanged();
      }}
    />
  );
}

export const expensesModule: AtelierModule = {
  id: "expenses",
  code: "MOD.20",
  order: 20,
  category: "studio",
  name: "Expense Ledger",
  jpName: "出納帳",
  enabled: true,
  tab: {
    title: "Expense Ledger",
    jpTitle: "出納帳",
    titleKey: "expensesTitle",
    icon: "wallet",
    singleton: true,
  },
  sidebar: {
    section: "workspace",
    label: "Expense Ledger",
    jpLabel: "出納帳",
    labelKey: "expensesTitle",
    icon: "wallet",
    order: 30,
  },
  renderPane: ({ ctx }) =>
    ctx.activeWorkspace ? (
      <ExpensesPane
        t={ctx.t}
        bilingual={ctx.bilingual}
        workspaces={ctx.workspaces}
        activeWorkspaceId={ctx.activeWorkspace.id}
        onOpenReceiptPath={(p, wsId) => ctx.shell?.openReceiptPath?.(p, wsId)}
        refreshSignal={ctx.shell?.expensesRefreshTick ?? 0}
        locale={ctx.locale}
        city={(ctx.city as any) ?? "jakarta"}
        dateFormat={ctx.dateFormat ?? "system"}
      />
    ) : null,
  docs: {
    summary:
      "Studio & personal expense/income ledger with custom wallets (Cash, GoPay, Bank, etc.), transfers, multi-currency FX (USD/JPY/IDR), budgets, charts, receipt linking, and CSV import/export.",
    capabilities: [
      "Create and manage custom wallets (Cash, GoPay, OVO, Bank, Card, Crypto) with live auto-calculated balances",
      "Every income, expense, and wallet-to-wallet transfer updates wallet balances immediately",
      "Live USD/JPY/IDR FX normalization, monthly budgets, charts, receipt linking, and CSV import/export",
    ],
    shortcuts: ["Alt+E"],
    aiContext:
      "Multi-currency studio & personal expense/income ledger with custom wallets (Cash, GoPay, Bank, etc.), wallet transfers, live balances, budgets, receipt linking, and CSV import/export.",
  },
  quickActions: [
    {
      id: "open-expenses-ledger",
      moduleId: "expenses",
      labelKey: "expensesQuickTitle",
      descriptionKey: "expensesQuickDesc",
      shortcut: "alt+e",
      icon: "wallet",
      order: 27,
    },
  ],
  contextActions: [
    {
      id: "log-as-expense-receipt",
      moduleId: "expenses",
      label: "Attach to New Expense...",
      target: "item",
      extensions: ["png", "jpg", "jpeg", "webp", "pdf", "txt", "csv"],
      secondary: true,
      group: "metadata",
    },
  ],
  onQuickAction: (action, ctx) => {
    if (action.id === "open-expenses-ledger") {
      ctx.openExpenses();
    }
  },
  onAction: (action, item, ctx) => {
    if (action.id === "log-as-expense-receipt" && item) {
      ctx.openModal(LOG_RECEIPT_EXPENSE_MODAL_ID, item);
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    if (
      !inInput &&
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      !ctx.activeModal &&
      (e.code === "KeyE" || e.key.toLowerCase() === "e")
    ) {
      e.preventDefault();
      ctx.openExpenses();
      return true;
    }
    return false;
  },
  renderModal: (ctx) => {
    if (ctx.activeModal?.id !== LOG_RECEIPT_EXPENSE_MODAL_ID) return null;
    const item = ctx.activeModal.payload as WorkspaceItem | undefined;
    if (!item) return null;
    return <LogReceiptModalHost ctx={ctx} item={item} />;
  },
};
