use std::fs;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::core::db::{new_id, now_unix, AppState};
use crate::core::module_db::open_existing_module_db_for_active_root;

const EXPENSES_MODULE_ID: &str = "expenses";

fn init_expenses_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS expense_wallets (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            wallet_type TEXT NOT NULL DEFAULT 'cash',
            currency TEXT NOT NULL DEFAULT 'IDR',
            initial_balance REAL NOT NULL DEFAULT 0.0,
            note TEXT NOT NULL DEFAULT '',
            archived INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS expenses (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL DEFAULT '',
            wallet_id TEXT NOT NULL DEFAULT '',
            transfer_to_wallet_id TEXT NOT NULL DEFAULT '',
            kind TEXT NOT NULL DEFAULT 'expense',
            amount REAL NOT NULL DEFAULT 0.0,
            currency TEXT NOT NULL DEFAULT 'USD',
            category TEXT NOT NULL DEFAULT 'Other',
            title TEXT NOT NULL DEFAULT '',
            vendor TEXT NOT NULL DEFAULT '',
            date TEXT NOT NULL,
            payment_method TEXT NOT NULL DEFAULT 'Card',
            recurring TEXT NOT NULL DEFAULT 'none',
            tags_json TEXT NOT NULL DEFAULT '[]',
            note TEXT NOT NULL DEFAULT '',
            receipt_path TEXT NOT NULL DEFAULT '',
            receipt_workspace_id TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date DESC);
        CREATE INDEX IF NOT EXISTS idx_expenses_workspace ON expenses(workspace_id);

        CREATE TABLE IF NOT EXISTS expense_budgets (
            id TEXT PRIMARY KEY,
            scope TEXT NOT NULL DEFAULT 'all',
            month TEXT NOT NULL DEFAULT 'default',
            category TEXT NOT NULL DEFAULT '__total__',
            amount REAL NOT NULL DEFAULT 0.0,
            currency TEXT NOT NULL DEFAULT 'USD',
            updated_at INTEGER NOT NULL,
            UNIQUE(scope, month, category)
        );",
    )
    .map_err(|e| format!("failed to initialize expenses plugin.db schema: {e}"))
}

pub(crate) fn with_expenses_db<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<T, String> {
    state
        .module_dbs
        .with_db(state, EXPENSES_MODULE_ID, init_expenses_schema, f)
}

pub(crate) fn with_expenses_db_if_exists<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<Option<T>, String> {
    state
        .module_dbs
        .with_db_if_exists(state, EXPENSES_MODULE_ID, init_expenses_schema, f)
}

/// Updates `expenses.receipt_path` in the isolated expenses DB when a workspace file is moved/relinked.
pub(crate) fn rewrite_receipt_paths_for_active_root(
    old_workspace_id: &str,
    new_workspace_id: &str,
    old_rel: &str,
    new_rel: &str,
    old_abs_str: &str,
    new_abs_str: &str,
    old_abs_fwd: &str,
) {
    let Ok(Some(conn)) = open_existing_module_db_for_active_root(EXPENSES_MODULE_ID) else {
        return;
    };
    let _ = conn.execute(
        "UPDATE expenses
         SET receipt_path = ?1, receipt_workspace_id = ?2
         WHERE receipt_workspace_id = ?3 AND receipt_path = ?4",
        params![new_rel, new_workspace_id, old_workspace_id, old_rel],
    );
    let _ = conn.execute(
        "UPDATE expenses
         SET receipt_path = ?1, receipt_workspace_id = ?2
         WHERE receipt_path = ?3 OR receipt_path = ?4",
        params![new_abs_str, new_workspace_id, old_abs_str, old_abs_fwd],
    );
}

/// Returns `receipt_path` values referenced by expenses in the isolated expenses DB for reconcile checks.
pub(crate) fn collect_referenced_receipt_paths_for_active_root(workspace_id: &str) -> Vec<String> {
    let Ok(Some(conn)) = open_existing_module_db_for_active_root(EXPENSES_MODULE_ID) else {
        return Vec::new();
    };
    let Ok(mut stmt) = conn.prepare(
        "SELECT receipt_path FROM expenses WHERE receipt_workspace_id = ?1 AND receipt_path != ''",
    ) else {
        return Vec::new();
    };
    let Ok(rows) = stmt.query_map(params![workspace_id], |r| r.get::<_, String>(0)) else {
        return Vec::new();
    };
    rows.flatten().collect()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseWalletDto {
    pub id: String,
    pub name: String,
    pub wallet_type: String,
    pub currency: String,
    pub initial_balance: f64,
    pub note: String,
    pub archived: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WalletInput {
    pub name: String,
    pub wallet_type: String,
    pub currency: String,
    pub initial_balance: Option<f64>,
    pub note: Option<String>,
    pub archived: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseEntryDto {
    pub id: String,
    pub workspace_id: String,
    pub wallet_id: String,
    pub transfer_to_wallet_id: String,
    pub kind: String,
    pub amount: f64,
    pub currency: String,
    pub category: String,
    pub title: String,
    pub vendor: String,
    pub date: String,
    pub payment_method: String,
    pub recurring: String,
    pub tags: Vec<String>,
    pub note: String,
    pub receipt_path: String,
    pub receipt_workspace_id: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseInput {
    pub workspace_id: Option<String>,
    pub wallet_id: String,
    pub transfer_to_wallet_id: Option<String>,
    pub kind: String,
    pub amount: f64,
    pub currency: String,
    pub category: String,
    pub title: String,
    pub vendor: Option<String>,
    pub date: String,
    pub payment_method: Option<String>,
    pub recurring: Option<String>,
    pub tags: Option<Vec<String>>,
    pub note: Option<String>,
    pub receipt_path: Option<String>,
    pub receipt_workspace_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseBudgetDto {
    pub id: String,
    pub scope: String,
    pub month: String,
    pub category: String,
    pub amount: f64,
    pub currency: String,
    pub updated_at: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertBudgetInput {
    pub scope: String,
    pub month: String,
    pub category: String,
    pub amount: f64,
    pub currency: String,
}

fn map_wallet(row: &rusqlite::Row<'_>) -> rusqlite::Result<ExpenseWalletDto> {
    Ok(ExpenseWalletDto {
        id: row.get(0)?,
        name: row.get(1)?,
        wallet_type: row.get(2)?,
        currency: row.get(3)?,
        initial_balance: row.get(4)?,
        note: row.get(5)?,
        archived: row.get::<_, i64>(6)? != 0,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

#[tauri::command]
pub fn list_expense_wallets(state: State<'_, AppState>) -> Result<Vec<ExpenseWalletDto>, String> {
    Ok(with_expenses_db_if_exists(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, name, wallet_type, currency, initial_balance, note, archived, created_at, updated_at
                 FROM expense_wallets
                 ORDER BY archived ASC, created_at ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], map_wallet)
            .map_err(|e| e.to_string())?;
        Ok(rows.flatten().collect())
    })?
    .unwrap_or_default())
}

#[tauri::command]
pub fn create_expense_wallet(
    state: State<'_, AppState>,
    input: WalletInput,
) -> Result<ExpenseWalletDto, String> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err("Wallet name cannot be empty".into());
    }
    let initial_balance = input.initial_balance.unwrap_or(0.0);
    if !initial_balance.is_finite() {
        return Err("Initial balance must be a valid number".into());
    }
    let wallet_type = {
        let t = input.wallet_type.trim().to_lowercase();
        if t.is_empty() { "other".to_string() } else { t }
    };
    let currency = {
        let c = input.currency.trim().to_uppercase();
        if c.is_empty() { "IDR".to_string() } else { c }
    };
    let note = input.note.unwrap_or_default().trim().to_string();
    let archived = input.archived.unwrap_or(false);
    let now = now_unix();
    let id = new_id();

    with_expenses_db(&state, |conn| {
        conn.execute(
            "INSERT INTO expense_wallets(id, name, wallet_type, currency, initial_balance, note, archived, created_at, updated_at)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
            params![
                &id,
                &name,
                &wallet_type,
                &currency,
                initial_balance,
                &note,
                if archived { 1 } else { 0 },
                now
            ],
        )
        .map_err(|e| format!("failed to create wallet: {e}"))?;

        Ok(ExpenseWalletDto {
            id,
            name,
            wallet_type,
            currency,
            initial_balance,
            note,
            archived,
            created_at: now,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn update_expense_wallet(
    state: State<'_, AppState>,
    id: String,
    input: WalletInput,
) -> Result<ExpenseWalletDto, String> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err("Wallet name cannot be empty".into());
    }
    let initial_balance = input.initial_balance.unwrap_or(0.0);
    if !initial_balance.is_finite() {
        return Err("Initial balance must be a valid number".into());
    }
    let wallet_type = {
        let t = input.wallet_type.trim().to_lowercase();
        if t.is_empty() { "other".to_string() } else { t }
    };
    let currency = {
        let c = input.currency.trim().to_uppercase();
        if c.is_empty() { "IDR".to_string() } else { c }
    };
    let note = input.note.unwrap_or_default().trim().to_string();
    let archived = input.archived.unwrap_or(false);
    let now = now_unix();

    with_expenses_db(&state, |conn| {
        let created_at: i64 = conn
            .query_row(
                "SELECT created_at FROM expense_wallets WHERE id = ?1",
                params![&id],
                |r| r.get(0),
            )
            .unwrap_or(now);

        conn.execute(
            "UPDATE expense_wallets SET
                name = ?1, wallet_type = ?2, currency = ?3, initial_balance = ?4,
                note = ?5, archived = ?6, updated_at = ?7
             WHERE id = ?8",
            params![
                &name,
                &wallet_type,
                &currency,
                initial_balance,
                &note,
                if archived { 1 } else { 0 },
                now,
                &id
            ],
        )
        .map_err(|e| format!("failed to update wallet: {e}"))?;

        Ok(ExpenseWalletDto {
            id,
            name,
            wallet_type,
            currency,
            initial_balance,
            note,
            archived,
            created_at,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn delete_expense_wallet(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_expenses_db_if_exists(&state, |conn| {
        let linked: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM expenses WHERE wallet_id = ?1 OR transfer_to_wallet_id = ?1",
                params![&id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if linked > 0 {
            return Err(format!(
                "Cannot delete wallet with {linked} linked transaction(s). Archive it or reassign transactions first."
            ));
        }
        conn.execute("DELETE FROM expense_wallets WHERE id = ?1", params![id])
            .map_err(|e| format!("failed to delete wallet: {e}"))?;
        Ok(())
    })?;
    Ok(())
}

fn map_expense(row: &rusqlite::Row<'_>) -> rusqlite::Result<ExpenseEntryDto> {
    let tags_json: String = row.get(13)?;
    let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
    Ok(ExpenseEntryDto {
        id: row.get(0)?,
        workspace_id: row.get(1)?,
        wallet_id: row.get(2)?,
        transfer_to_wallet_id: row.get(3)?,
        kind: row.get(4)?,
        amount: row.get(5)?,
        currency: row.get(6)?,
        category: row.get(7)?,
        title: row.get(8)?,
        vendor: row.get(9)?,
        date: row.get(10)?,
        payment_method: row.get(11)?,
        recurring: row.get(12)?,
        tags,
        note: row.get(14)?,
        receipt_path: row.get(15)?,
        receipt_workspace_id: row.get(16)?,
        created_at: row.get(17)?,
        updated_at: row.get(18)?,
    })
}

fn normalize_kind(raw: &str) -> String {
    match raw.trim().to_lowercase().as_str() {
        "income" => "income".to_string(),
        "transfer" => "transfer".to_string(),
        _ => "expense".to_string(),
    }
}

#[tauri::command]
pub fn list_expenses(
    state: State<'_, AppState>,
    workspace_id: Option<String>,
    month: Option<String>,
) -> Result<Vec<ExpenseEntryDto>, String> {
    let ws_filter = workspace_id.map(|s| s.trim().to_string());
    let month_prefix = month
        .map(|m| m.trim().to_string())
        .filter(|m| !m.is_empty() && m != "all");

    Ok(with_expenses_db_if_exists(&state, |conn| {
        let mut sql = String::from(
            "SELECT id, workspace_id, wallet_id, transfer_to_wallet_id, kind, amount, currency,
                    category, title, vendor, date, payment_method, recurring, tags_json, note,
                    receipt_path, receipt_workspace_id, created_at, updated_at
             FROM expenses WHERE 1=1",
        );
        let mut bind_values: Vec<String> = Vec::new();

        if let Some(ws) = ws_filter {
            if ws == "__personal__" {
                sql.push_str(" AND workspace_id = ''");
            } else if !ws.is_empty() && ws != "all" {
                bind_values.push(ws);
                sql.push_str(&format!(" AND workspace_id = ?{}", bind_values.len()));
            }
        }

        if let Some(mp) = month_prefix {
            bind_values.push(format!("{mp}%"));
            sql.push_str(&format!(" AND date LIKE ?{}", bind_values.len()));
        }

        sql.push_str(" ORDER BY date DESC, created_at DESC LIMIT 2000");

        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let mut rows_out = Vec::new();
        match bind_values.len() {
            0 => {
                let rows = stmt
                    .query_map([], map_expense)
                    .map_err(|e| e.to_string())?;
                for r in rows.flatten() {
                    rows_out.push(r);
                }
            }
            1 => {
                let rows = stmt
                    .query_map(params![&bind_values[0]], map_expense)
                    .map_err(|e| e.to_string())?;
                for r in rows.flatten() {
                    rows_out.push(r);
                }
            }
            _ => {
                let rows = stmt
                    .query_map(params![&bind_values[0], &bind_values[1]], map_expense)
                    .map_err(|e| e.to_string())?;
                for r in rows.flatten() {
                    rows_out.push(r);
                }
            }
        }

        Ok(rows_out)
    })?
    .unwrap_or_default())
}

#[tauri::command]
pub fn create_expense(
    state: State<'_, AppState>,
    input: ExpenseInput,
) -> Result<ExpenseEntryDto, String> {
    if !input.amount.is_finite() || input.amount < 0.0 {
        return Err("Amount must be a non-negative number".into());
    }
    let title = input.title.trim().to_string();
    if title.is_empty() {
        return Err("Title cannot be empty".into());
    }
    let date = input.date.trim().to_string();
    if date.len() < 8 {
        return Err("Date must be YYYY-MM-DD".into());
    }
    let wallet_id = input.wallet_id.trim().to_string();
    if wallet_id.is_empty() {
        return Err("A wallet must be selected for every transaction".into());
    }

    let kind = normalize_kind(&input.kind);
    let transfer_to_wallet_id = if kind == "transfer" {
        let to = input.transfer_to_wallet_id.unwrap_or_default().trim().to_string();
        if to.is_empty() || to == wallet_id {
            return Err("Select a different destination wallet for transfers".into());
        }
        to
    } else {
        String::new()
    };

    with_expenses_db(&state, |conn| {
        let id = new_id();
        let now = now_unix();
        let workspace_id = input.workspace_id.unwrap_or_default().trim().to_string();
        let currency = {
            let c = input.currency.trim().to_uppercase();
            if c.is_empty() { "IDR".to_string() } else { c }
        };
        let category = if kind == "transfer" {
            "Transfer".to_string()
        } else {
            let c = input.category.trim().to_string();
            if c.is_empty() { "Other".to_string() } else { c }
        };
        let vendor = input.vendor.unwrap_or_default().trim().to_string();
        let payment_method = input
            .payment_method
            .unwrap_or_else(|| "Wallet".to_string())
            .trim()
            .to_string();
        let recurring = input
            .recurring
            .unwrap_or_else(|| "none".to_string())
            .trim()
            .to_string();
        let tags: Vec<String> = input
            .tags
            .unwrap_or_default()
            .into_iter()
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty())
            .collect();
        let tags_json = serde_json::to_string(&tags).unwrap_or_else(|_| "[]".to_string());
        let note = input.note.unwrap_or_default().trim().to_string();
        let receipt_path = input.receipt_path.unwrap_or_default().trim().to_string();
        let receipt_workspace_id = input
            .receipt_workspace_id
            .unwrap_or_default()
            .trim()
            .to_string();

        conn.execute(
            "INSERT INTO expenses(
                id, workspace_id, wallet_id, transfer_to_wallet_id, kind, amount, currency,
                category, title, vendor, date, payment_method, recurring, tags_json, note,
                receipt_path, receipt_workspace_id, created_at, updated_at
             ) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19)",
            params![
                &id,
                &workspace_id,
                &wallet_id,
                &transfer_to_wallet_id,
                &kind,
                input.amount,
                &currency,
                &category,
                &title,
                &vendor,
                &date,
                &payment_method,
                &recurring,
                &tags_json,
                &note,
                &receipt_path,
                &receipt_workspace_id,
                now,
                now
            ],
        )
        .map_err(|e| format!("failed to create expense: {e}"))?;

        Ok(ExpenseEntryDto {
            id,
            workspace_id,
            wallet_id,
            transfer_to_wallet_id,
            kind,
            amount: input.amount,
            currency,
            category,
            title,
            vendor,
            date,
            payment_method,
            recurring,
            tags,
            note,
            receipt_path,
            receipt_workspace_id,
            created_at: now,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn update_expense(
    state: State<'_, AppState>,
    id: String,
    input: ExpenseInput,
) -> Result<ExpenseEntryDto, String> {
    if !input.amount.is_finite() || input.amount < 0.0 {
        return Err("Amount must be a non-negative number".into());
    }
    let title = input.title.trim().to_string();
    if title.is_empty() {
        return Err("Title cannot be empty".into());
    }
    let wallet_id = input.wallet_id.trim().to_string();
    if wallet_id.is_empty() {
        return Err("A wallet must be selected for every transaction".into());
    }

    let kind = normalize_kind(&input.kind);
    let transfer_to_wallet_id = if kind == "transfer" {
        let to = input.transfer_to_wallet_id.unwrap_or_default().trim().to_string();
        if to.is_empty() || to == wallet_id {
            return Err("Select a different destination wallet for transfers".into());
        }
        to
    } else {
        String::new()
    };

    with_expenses_db(&state, |conn| {
        let now = now_unix();
        let workspace_id = input.workspace_id.unwrap_or_default().trim().to_string();
        let currency = {
            let c = input.currency.trim().to_uppercase();
            if c.is_empty() { "IDR".to_string() } else { c }
        };
        let category = if kind == "transfer" {
            "Transfer".to_string()
        } else {
            let c = input.category.trim().to_string();
            if c.is_empty() { "Other".to_string() } else { c }
        };
        let vendor = input.vendor.unwrap_or_default().trim().to_string();
        let date = input.date.trim().to_string();
        let payment_method = input
            .payment_method
            .unwrap_or_else(|| "Wallet".to_string())
            .trim()
            .to_string();
        let recurring = input
            .recurring
            .unwrap_or_else(|| "none".to_string())
            .trim()
            .to_string();
        let tags: Vec<String> = input
            .tags
            .unwrap_or_default()
            .into_iter()
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty())
            .collect();
        let tags_json = serde_json::to_string(&tags).unwrap_or_else(|_| "[]".to_string());
        let note = input.note.unwrap_or_default().trim().to_string();
        let receipt_path = input.receipt_path.unwrap_or_default().trim().to_string();
        let receipt_workspace_id = input
            .receipt_workspace_id
            .unwrap_or_default()
            .trim()
            .to_string();

        let created_at: i64 = conn
            .query_row(
                "SELECT created_at FROM expenses WHERE id = ?1",
                params![&id],
                |r| r.get(0),
            )
            .unwrap_or(now);

        conn.execute(
            "UPDATE expenses SET
                workspace_id = ?1, wallet_id = ?2, transfer_to_wallet_id = ?3, kind = ?4,
                amount = ?5, currency = ?6, category = ?7, title = ?8, vendor = ?9, date = ?10,
                payment_method = ?11, recurring = ?12, tags_json = ?13, note = ?14,
                receipt_path = ?15, receipt_workspace_id = ?16, updated_at = ?17
             WHERE id = ?18",
            params![
                &workspace_id,
                &wallet_id,
                &transfer_to_wallet_id,
                &kind,
                input.amount,
                &currency,
                &category,
                &title,
                &vendor,
                &date,
                &payment_method,
                &recurring,
                &tags_json,
                &note,
                &receipt_path,
                &receipt_workspace_id,
                now,
                &id
            ],
        )
        .map_err(|e| format!("failed to update expense: {e}"))?;

        Ok(ExpenseEntryDto {
            id,
            workspace_id,
            wallet_id,
            transfer_to_wallet_id,
            kind,
            amount: input.amount,
            currency,
            category,
            title,
            vendor,
            date,
            payment_method,
            recurring,
            tags,
            note,
            receipt_path,
            receipt_workspace_id,
            created_at,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn delete_expense(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_expenses_db_if_exists(&state, |conn| {
        conn.execute("DELETE FROM expenses WHERE id = ?1", params![id])
            .map_err(|e| format!("failed to delete expense: {e}"))?;
        Ok(())
    })?;
    Ok(())
}

#[tauri::command]
pub fn bulk_import_expenses(
    state: State<'_, AppState>,
    entries: Vec<ExpenseInput>,
) -> Result<usize, String> {
    with_expenses_db(&state, |conn| {
        let now = now_unix();
        let mut count = 0usize;

        for input in entries {
            if !input.amount.is_finite() || input.amount < 0.0 {
                continue;
            }
            let title = input.title.trim().to_string();
            let date = input.date.trim().to_string();
            let wallet_id = input.wallet_id.trim().to_string();
            if title.is_empty() || date.len() < 8 || wallet_id.is_empty() {
                continue;
            }
            let id = new_id();
            let workspace_id = input.workspace_id.unwrap_or_default().trim().to_string();
            let kind = normalize_kind(&input.kind);
            let transfer_to_wallet_id = if kind == "transfer" {
                input.transfer_to_wallet_id.unwrap_or_default().trim().to_string()
            } else {
                String::new()
            };
            let currency = {
                let c = input.currency.trim().to_uppercase();
                if c.is_empty() { "IDR".to_string() } else { c }
            };
            let category = if kind == "transfer" {
                "Transfer".to_string()
            } else {
                let c = input.category.trim().to_string();
                if c.is_empty() { "Other".to_string() } else { c }
            };
            let vendor = input.vendor.unwrap_or_default().trim().to_string();
            let payment_method = input
                .payment_method
                .unwrap_or_else(|| "Wallet".to_string())
                .trim()
                .to_string();
            let recurring = input
                .recurring
                .unwrap_or_else(|| "none".to_string())
                .trim()
                .to_string();
            let tags: Vec<String> = input
                .tags
                .unwrap_or_default()
                .into_iter()
                .map(|t| t.trim().to_string())
                .filter(|t| !t.is_empty())
                .collect();
            let tags_json = serde_json::to_string(&tags).unwrap_or_else(|_| "[]".to_string());
            let note = input.note.unwrap_or_default().trim().to_string();
            let receipt_path = input.receipt_path.unwrap_or_default().trim().to_string();
            let receipt_workspace_id = input
                .receipt_workspace_id
                .unwrap_or_default()
                .trim()
                .to_string();

            if conn
                .execute(
                    "INSERT INTO expenses(
                        id, workspace_id, wallet_id, transfer_to_wallet_id, kind, amount, currency,
                        category, title, vendor, date, payment_method, recurring, tags_json, note,
                        receipt_path, receipt_workspace_id, created_at, updated_at
                     ) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19)",
                    params![
                        &id,
                        &workspace_id,
                        &wallet_id,
                        &transfer_to_wallet_id,
                        &kind,
                        input.amount,
                        &currency,
                        &category,
                        &title,
                        &vendor,
                        &date,
                        &payment_method,
                        &recurring,
                        &tags_json,
                        &note,
                        &receipt_path,
                        &receipt_workspace_id,
                        now,
                        now
                    ],
                )
                .is_ok()
            {
                count += 1;
            }
        }

        Ok(count)
    })
}

#[tauri::command]
pub fn list_expense_budgets(
    state: State<'_, AppState>,
) -> Result<Vec<ExpenseBudgetDto>, String> {
    Ok(with_expenses_db_if_exists(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, scope, month, category, amount, currency, updated_at
                 FROM expense_budgets
                 ORDER BY scope ASC, month ASC, category ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(ExpenseBudgetDto {
                    id: row.get(0)?,
                    scope: row.get(1)?,
                    month: row.get(2)?,
                    category: row.get(3)?,
                    amount: row.get(4)?,
                    currency: row.get(5)?,
                    updated_at: row.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.flatten().collect())
    })?
    .unwrap_or_default())
}

#[tauri::command]
pub fn upsert_expense_budget(
    state: State<'_, AppState>,
    input: UpsertBudgetInput,
) -> Result<ExpenseBudgetDto, String> {
    if !input.amount.is_finite() || input.amount < 0.0 {
        return Err("Budget amount must be non-negative".into());
    }
    with_expenses_db(&state, |conn| {
        let now = now_unix();
        let scope = if input.scope.trim().is_empty() {
            "all".to_string()
        } else {
            input.scope.trim().to_string()
        };
        let month = if input.month.trim().is_empty() {
            "default".to_string()
        } else {
            input.month.trim().to_string()
        };
        let category = if input.category.trim().is_empty() {
            "__total__".to_string()
        } else {
            input.category.trim().to_string()
        };
        let currency = if input.currency.trim().is_empty() {
            "USD".to_string()
        } else {
            input.currency.trim().to_uppercase()
        };

        let existing_id: Option<String> = conn
            .query_row(
                "SELECT id FROM expense_budgets WHERE scope = ?1 AND month = ?2 AND category = ?3",
                params![&scope, &month, &category],
                |r| r.get(0),
            )
            .ok();

        let id = existing_id.unwrap_or_else(new_id);
        conn.execute(
            "INSERT INTO expense_budgets(id, scope, month, category, amount, currency, updated_at)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(scope, month, category) DO UPDATE SET
               amount = excluded.amount,
               currency = excluded.currency,
               updated_at = excluded.updated_at",
            params![&id, &scope, &month, &category, input.amount, &currency, now],
        )
        .map_err(|e| format!("failed to save budget: {e}"))?;

        Ok(ExpenseBudgetDto {
            id,
            scope,
            month,
            category,
            amount: input.amount,
            currency,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn delete_expense_budget(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_expenses_db_if_exists(&state, |conn| {
        conn.execute("DELETE FROM expense_budgets WHERE id = ?1", params![id])
            .map_err(|e| format!("failed to delete budget: {e}"))?;
        Ok(())
    })?;
    Ok(())
}

#[tauri::command]
pub fn export_expenses_csv_file(path: String, csv_content: String) -> Result<(), String> {
    fs::write(&path, csv_content).map_err(|e| format!("failed to write CSV file: {e}"))
}

#[tauri::command]
pub fn read_expenses_csv_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("failed to read CSV file: {e}"))
}
