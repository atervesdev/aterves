import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Dices,
  Download,
  Eye,
  EyeOff,
  FileLock2,
  FilePlus2,
  KeyRound,
  Lock,
  LockOpen,
  RefreshCw,
  Shield,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { Button, Dropdown, Input, Modal, Textarea } from "../../core/ui";
import {
  vaultChangeMasterPassword,
  vaultCopySecret,
  vaultCreateTextFile,
  vaultDownloadRecoveryKit,
  vaultGeneratePassword,
  vaultGetStatus,
  vaultRegenerateRecoveryKeys,
  vaultUnlock,
  vaultUpdateSettings,
  vaultWipe,
} from "./api";
import type { WorkspaceItem } from "../../core/types";
import type { VaultFolder, VaultItem, VaultRecoveryKit, VaultStatus } from "./types";

// ============================================================================
// Password Strength Helper
// ============================================================================

export function evaluatePasswordStrength(pw: string): {
  score: number; // 0..4
  label: string;
  color: string;
} {
  if (!pw) return { score: 0, label: "Empty", color: "var(--ink-faint)" };
  let points = 0;
  if (pw.length >= 10) points += 1;
  if (pw.length >= 14) points += 1;
  if (pw.length >= 20) points += 1;
  const classes = [
    /[a-z]/.test(pw),
    /[A-Z]/.test(pw),
    /[0-9]/.test(pw),
    /[^a-zA-Z0-9]/.test(pw),
  ].filter(Boolean).length;
  if (classes >= 2) points += 1;
  if (classes >= 3) points += 1;
  if (classes >= 4) points += 1;

  if (pw.length < 10) {
    return { score: 1, label: "Too short (min 10)", color: "#dc2626" };
  }
  if (points <= 2) return { score: 1, label: "Weak", color: "#dc2626" };
  if (points === 3) return { score: 2, label: "Fair", color: "#d97706" };
  if (points <= 5) return { score: 3, label: "Strong", color: "#16a34a" };
  return { score: 4, label: "Excellent", color: "var(--accent)" };
}

// ============================================================================
// Password / Passphrase Generator Modal
// ============================================================================

export function PasswordGeneratorModal({
  open,
  onClose,
  onUseValue,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  onUseValue?: (value: string) => void;
  onToast: (msg: string) => void;
}) {
  const [mode, setMode] = useState<"password" | "passphrase">("password");
  const [length, setLength] = useState(22);
  const [uppercase, setUppercase] = useState(true);
  const [lowercase, setLowercase] = useState(true);
  const [digits, setDigits] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [avoidAmbiguous, setAvoidAmbiguous] = useState(false);

  const [wordCount, setWordCount] = useState(5);
  const [separator, setSeparator] = useState("-");
  const [capitalize, setCapitalize] = useState(true);
  const [includeNumber, setIncludeNumber] = useState(true);

  const [generated, setGenerated] = useState("");
  const [copied, setCopied] = useState(false);

  const regenerate = async () => {
    try {
      const val = await vaultGeneratePassword({
        mode,
        length,
        uppercase,
        lowercase,
        digits,
        symbols,
        avoidAmbiguous,
        wordCount,
        separator,
        capitalize,
        includeNumber,
      });
      setGenerated(val);
      setCopied(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    if (open) {
      void regenerate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    mode,
    length,
    uppercase,
    lowercase,
    digits,
    symbols,
    avoidAmbiguous,
    wordCount,
    separator,
    capitalize,
    includeNumber,
  ]);

  const handleCopy = async () => {
    if (!generated) return;
    try {
      const clearSecs = await vaultCopySecret(generated);
      setCopied(true);
      onToast(
        clearSecs > 0
          ? `Copied securely (auto-clears in ${clearSecs}s)`
          : "Copied to clipboard"
      );
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      await navigator.clipboard.writeText(generated);
      setCopied(true);
      onToast("Copied to clipboard");
    }
  };

  if (!open) return null;

  return (
    <Modal
      onClose={onClose}
      title="Password Generator"
      subtitle="CSPRNG · Rust OsRng"
      size="md"
    >
      <div className="p-5 space-y-4">
        <div
          className="p-3 border rounded-[2px] flex items-center justify-between gap-2"
          style={{
            backgroundColor: "var(--bg-base)",
            borderColor: "var(--rule-strong)",
          }}
        >
          <code
            className="font-mono-tech text-[13px] break-all select-all leading-relaxed"
            style={{ color: "var(--ink-primary)" }}
          >
            {generated || "—"}
          </code>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void regenerate()}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
              title="Regenerate"
            >
              <RefreshCw className="w-3.5 h-3.5 stroke-[1.4]" />
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: copied ? "var(--accent)" : "var(--ink-secondary)" }}
              title="Copy securely"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 stroke-[1.6]" />
              ) : (
                <Copy className="w-3.5 h-3.5 stroke-[1.4]" />
              )}
            </button>
          </div>
        </div>

        {/* Mode toggle */}
        <div className="flex items-center gap-1.5">
          {(["password", "passphrase"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className="flex-1 h-8 rounded-[2px] border font-mono-tech text-[11px] uppercase tracking-[0.12em] cursor-pointer transition-colors"
              style={{
                borderColor: mode === m ? "var(--accent)" : "var(--rule)",
                backgroundColor:
                  mode === m ? "var(--accent-soft)" : "transparent",
                color: mode === m ? "var(--accent)" : "var(--ink-muted)",
              }}
            >
              {m === "password" ? "Random Password" : "Passphrase"}
            </button>
          ))}
        </div>

        {mode === "password" ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span
                className="font-mono-tech text-[10.5px] uppercase tracking-[0.12em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Length: {length}
              </span>
              <input
                type="range"
                min={8}
                max={64}
                value={length}
                onChange={(e) => setLength(Number(e.target.value))}
                className="flex-1 accent-[var(--accent)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                { label: "Uppercase (A–Z)", val: uppercase, set: setUppercase },
                { label: "Lowercase (a–z)", val: lowercase, set: setLowercase },
                { label: "Digits (0–9)", val: digits, set: setDigits },
                { label: "Symbols (!@#$)", val: symbols, set: setSymbols },
                {
                  label: "Avoid ambiguous (0O1lI)",
                  val: avoidAmbiguous,
                  set: setAvoidAmbiguous,
                },
              ].map((opt) => (
                <label
                  key={opt.label}
                  className="flex items-center gap-2 text-[12px] cursor-pointer select-none"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  <input
                    type="checkbox"
                    checked={opt.val}
                    onChange={(e) => opt.set(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span
                className="font-mono-tech text-[10.5px] uppercase tracking-[0.12em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Words: {wordCount}
              </span>
              <input
                type="range"
                min={3}
                max={9}
                value={wordCount}
                onChange={(e) => setWordCount(Number(e.target.value))}
                className="flex-1 accent-[var(--accent)]"
              />
            </div>
            <div className="flex items-center gap-3">
              <span
                className="font-mono-tech text-[10.5px] uppercase tracking-[0.12em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Separator
              </span>
              <div className="flex items-center gap-1">
                {["-", ".", "_", " "].map((sep) => (
                  <button
                    key={sep}
                    type="button"
                    onClick={() => setSeparator(sep)}
                    className="px-2.5 h-7 rounded-[2px] border font-mono-tech text-[11px] cursor-pointer"
                    style={{
                      borderColor:
                        separator === sep ? "var(--accent)" : "var(--rule)",
                      color:
                        separator === sep
                          ? "var(--accent)"
                          : "var(--ink-secondary)",
                    }}
                  >
                    {sep === " " ? "space" : sep}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-4">
              <label
                className="flex items-center gap-2 text-[12px] cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
              >
                <input
                  type="checkbox"
                  checked={capitalize}
                  onChange={(e) => setCapitalize(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Capitalize
              </label>
              <label
                className="flex items-center gap-2 text-[12px] cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
              >
                <input
                  type="checkbox"
                  checked={includeNumber}
                  onChange={(e) => setIncludeNumber(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Include number
              </label>
            </div>
          </div>
        )}

        <div
          className="pt-3 border-t flex items-center justify-end gap-2"
          style={{ borderColor: "var(--rule)" }}
        >
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
          <Button variant="outline" size="sm" onClick={() => void handleCopy()}>
            <Copy className="w-3 h-3 stroke-[1.4]" />
            Copy
          </Button>
          {onUseValue && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                onUseValue(generated);
                onClose();
              }}
            >
              <Dices className="w-3 h-3 stroke-[1.4]" />
              Use Password
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ============================================================================
// Vault Security & Recovery Keys Modal (inside unlocked Vault)
// ============================================================================

export function VaultSecurityModal({
  open,
  status,
  onClose,
  onStatusUpdated,
  onWiped,
  onToast,
}: {
  open: boolean;
  status: VaultStatus;
  onClose: () => void;
  onStatusUpdated: (next: VaultStatus) => void;
  onWiped: (next: VaultStatus) => void;
  onToast: (msg: string) => void;
}) {
  const [section, setSection] = useState<
    "recovery" | "password" | "timers" | "danger"
  >("recovery");

  // Regenerate recovery keys state
  const [regenPassword, setRegenPassword] = useState("");
  const [regenBusy, setRegenBusy] = useState(false);
  const [regenError, setRegenError] = useState("");
  const [newKit, setNewKit] = useState<VaultRecoveryKit | null>(null);
  const [kitDownloaded, setKitDownloaded] = useState(false);
  const [kitConfirmed, setKitConfirmed] = useState(false);

  // Change master password state
  const [curPw, setCurPw] = useState("");
  const [nextPw, setNextPw] = useState("");
  const [nextPwConfirm, setNextPwConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");

  // Settings state
  const [autoLockMin, setAutoLockMin] = useState(status.autoLockMinutes);
  const [clipClearSec, setClipClearSec] = useState(status.clipboardClearSeconds);
  const [savingTimers, setSavingTimers] = useState(false);

  // Danger wipe state
  const [wipeText, setWipeText] = useState("");
  const [wipeBusy, setWipeBusy] = useState(false);
  const [wipeError, setWipeError] = useState("");

  useEffect(() => {
    if (open) {
      setAutoLockMin(status.autoLockMinutes);
      setClipClearSec(status.clipboardClearSeconds);
      setRegenPassword("");
      setRegenError("");
      setCurPw("");
      setNextPw("");
      setNextPwConfirm("");
      setPwError("");
      setWipeText("");
      setWipeError("");
    }
  }, [open, status.autoLockMinutes, status.clipboardClearSeconds]);

  const handleClose = () => {
    // Prevent closing if freshly regenerated recovery keys haven't been downloaded/acknowledged yet
    if (newKit && !(kitDownloaded && kitConfirmed)) {
      onToast("Please download and confirm your new Recovery Kit before closing.");
      return;
    }
    setNewKit(null);
    setKitDownloaded(false);
    setKitConfirmed(false);
    onClose();
  };

  const handleRegenerate = async () => {
    if (!regenPassword) {
      setRegenError("Enter your current Master Password to regenerate keys.");
      return;
    }
    setRegenBusy(true);
    setRegenError("");
    try {
      const kit = await vaultRegenerateRecoveryKeys(regenPassword);
      setNewKit(kit);
      setKitDownloaded(false);
      setKitConfirmed(false);
      setRegenPassword("");
      onStatusUpdated(kit.status);
    } catch (err) {
      setRegenError(err instanceof Error ? err.message : String(err));
    } finally {
      setRegenBusy(false);
    }
  };

  const handleDownloadNewKit = async () => {
    if (!newKit) return;
    try {
      const saved = await vaultDownloadRecoveryKit(
        newKit.recoveryKitText,
        newKit.status.vaultId
      );
      if (saved) {
        setKitDownloaded(true);
        onToast("New Recovery Kit saved.");
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    }
  };

  const handleChangeMasterPassword = async () => {
    if (!curPw) {
      setPwError("Enter your current Master Password.");
      return;
    }
    if (nextPw.length < 10) {
      setPwError("New Master Password must be at least 10 characters.");
      return;
    }
    if (nextPw !== nextPwConfirm) {
      setPwError("New passwords do not match.");
      return;
    }
    setPwBusy(true);
    setPwError("");
    try {
      const next = await vaultChangeMasterPassword(curPw, nextPw);
      onStatusUpdated(next);
      setCurPw("");
      setNextPw("");
      setNextPwConfirm("");
      onToast("Master Password updated. Your existing Recovery Keys remain valid.");
    } catch (err) {
      setPwError(err instanceof Error ? err.message : String(err));
    } finally {
      setPwBusy(false);
    }
  };

  const handleSaveTimers = async () => {
    setSavingTimers(true);
    try {
      const next = await vaultUpdateSettings(autoLockMin, clipClearSec);
      onStatusUpdated(next);
      onToast("Vault security timers saved.");
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingTimers(false);
    }
  };

  const handleWipe = async () => {
    setWipeBusy(true);
    setWipeError("");
    try {
      const next = await vaultWipe(wipeText);
      onWiped(next);
      setNewKit(null);
      onClose();
    } catch (err) {
      setWipeError(err instanceof Error ? err.message : String(err));
    } finally {
      setWipeBusy(false);
    }
  };

  const pwStrength = evaluatePasswordStrength(nextPw);

  if (!open) return null;

  return (
    <Modal
      onClose={handleClose}
      title="Vault Security & Recovery"
      subtitle={`VAULT ${status.vaultId.slice(0, 8).toUpperCase()} · XCHACHA20-POLY1305`}
      size="xl"
    >
      <div className="p-5 space-y-4">
        {/* Section Tabs */}
        <div
          className="flex items-center gap-1 border-b pb-2"
          style={{ borderColor: "var(--rule)" }}
        >
          {[
            { id: "recovery" as const, label: "Recovery Keys" },
            { id: "password" as const, label: "Master Password" },
            { id: "timers" as const, label: "Auto-Lock & Clipboard" },
            { id: "danger" as const, label: "Wipe Vault" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              disabled={Boolean(newKit)}
              onClick={() => setSection(tab.id)}
              className="px-2.5 h-7 rounded-[2px] font-mono-tech text-[10.5px] uppercase tracking-[0.1em] cursor-pointer transition-colors disabled:opacity-50"
              style={{
                backgroundColor:
                  section === tab.id ? "var(--bg-active)" : "transparent",
                color:
                  section === tab.id
                    ? tab.id === "danger"
                      ? "#dc2626"
                      : "var(--accent)"
                    : "var(--ink-muted)",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 1. Recovery Keys */}
        {section === "recovery" && (
          <div className="space-y-4">
            {!newKit ? (
              <>
                <div
                  className="p-3 border rounded-[2px] flex items-center justify-between gap-3"
                  style={{
                    backgroundColor: "var(--bg-base)",
                    borderColor:
                      status.recoveryKeysRemaining <= 2
                        ? "#d97706"
                        : "var(--rule)",
                  }}
                >
                  <div>
                    <div
                      className="text-[12.5px] font-medium"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {status.recoveryKeysRemaining} of 6 single-use recovery keys remaining
                    </div>
                    <div
                      className="text-[11px] mt-0.5"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Regenerating creates 6 brand-new keys and permanently invalidates all previous recovery keys.
                    </div>
                  </div>
                  <KeyRound
                    className="w-5 h-5 stroke-[1.3] shrink-0"
                    style={{
                      color:
                        status.recoveryKeysRemaining <= 2
                          ? "#d97706"
                          : "var(--accent)",
                    }}
                  />
                </div>

                <div className="space-y-2">
                  <label
                    className="block font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Confirm Current Master Password
                  </label>
                  <Input
                    className="w-full"
                    type="password"
                    value={regenPassword}
                    onChange={(e) => setRegenPassword(e.target.value)}
                    placeholder="Enter current Master Password"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleRegenerate();
                    }}
                  />
                  {regenError && (
                    <p className="text-[11.5px]" style={{ color: "#dc2626" }}>
                      {regenError}
                    </p>
                  )}
                </div>

                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={regenBusy || !regenPassword}
                    onClick={() => void handleRegenerate()}
                  >
                    <RefreshCw className="w-3.5 h-3.5 stroke-[1.4]" />
                    {regenBusy
                      ? "Generating..."
                      : "Regenerate 6 Recovery Keys"}
                  </Button>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <div
                  className="p-3 border rounded-[2px] flex items-start gap-2.5"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    borderColor: "var(--accent)",
                  }}
                >
                  <ShieldAlert
                    className="w-4 h-4 stroke-[1.5] shrink-0 mt-0.5"
                    style={{ color: "var(--accent)" }}
                  />
                  <div className="text-[11.5px] leading-relaxed" style={{ color: "var(--ink-primary)" }}>
                    <strong>Old recovery keys are now invalid.</strong> Download this new Recovery Kit now — these keys are never stored in plaintext and will not be shown again once you close this dialog.
                  </div>
                </div>

                <div
                  className="p-3 border rounded-[2px] grid grid-cols-1 gap-1.5 font-mono-tech text-[11.5px]"
                  style={{
                    backgroundColor: "var(--bg-base)",
                    borderColor: "var(--rule-strong)",
                    color: "var(--ink-primary)",
                  }}
                >
                  {newKit.recoveryCodes.map((code, idx) => (
                    <div key={code} className="flex items-center justify-between gap-2">
                      <span>
                        <span style={{ color: "var(--ink-faint)" }}>
                          [{String(idx + 1).padStart(2, "0")}]{" "}
                        </span>
                        <span className="select-all">{code}</span>
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void handleDownloadNewKit()}
                  >
                    <Download className="w-3.5 h-3.5 stroke-[1.5]" />
                    {kitDownloaded
                      ? "Download Recovery Kit Again (.txt)"
                      : "Download Recovery Kit (.txt) *"}
                  </Button>
                  {kitDownloaded && (
                    <span
                      className="font-mono-tech text-[10.5px] flex items-center gap-1"
                      style={{ color: "#16a34a" }}
                    >
                      <Check className="w-3.5 h-3.5" />
                      Saved
                    </span>
                  )}
                </div>

                <label
                  className="flex items-start gap-2 text-[11.5px] cursor-pointer select-none pt-1"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  <input
                    type="checkbox"
                    checked={kitConfirmed}
                    onChange={(e) => setKitConfirmed(e.target.checked)}
                    className="mt-0.5 accent-[var(--accent)]"
                  />
                  <span>
                    I have saved my new Recovery Kit in a safe offline place. I understand that losing both my Master Password and these keys means permanent data loss.
                  </span>
                </label>

                <div className="flex justify-end pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!(kitDownloaded && kitConfirmed)}
                    onClick={() => {
                      setNewKit(null);
                      setKitDownloaded(false);
                      setKitConfirmed(false);
                      onToast("Recovery keys rotated.");
                    }}
                  >
                    Done
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2. Change Master Password */}
        {section === "password" && (
          <div className="space-y-3">
            <p className="text-[11.5px]" style={{ color: "var(--ink-muted)" }}>
              Changing your Master Password re-wraps your Vault Key with a fresh Argon2id salt. Your items stay encrypted and your unused Recovery Keys remain valid.
            </p>
            <div className="space-y-2.5">
              <div>
                <label
                  className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Current Master Password
                </label>
                <Input
                  className="w-full"
                  type={showPw ? "text" : "password"}
                  value={curPw}
                  onChange={(e) => setCurPw(e.target.value)}
                  placeholder="Current Master Password"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    New Master Password (min 10 chars)
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {showPw ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {showPw ? "Hide" : "Show"}
                  </button>
                </div>
                <Input
                  className="w-full"
                  type={showPw ? "text" : "password"}
                  value={nextPw}
                  onChange={(e) => setNextPw(e.target.value)}
                  placeholder="New Master Password"
                />
                {nextPw && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex-1 flex gap-1 h-1">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className="flex-1 rounded-[1px]"
                          style={{
                            backgroundColor:
                              pwStrength.score >= step
                                ? pwStrength.color
                                : "var(--rule)",
                          }}
                        />
                      ))}
                    </div>
                    <span
                      className="font-mono-tech text-[10px]"
                      style={{ color: pwStrength.color }}
                    >
                      {pwStrength.label}
                    </span>
                  </div>
                )}
              </div>
              <div>
                <label
                  className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Confirm New Master Password
                </label>
                <Input
                  className="w-full"
                  type={showPw ? "text" : "password"}
                  value={nextPwConfirm}
                  onChange={(e) => setNextPwConfirm(e.target.value)}
                  placeholder="Repeat new Master Password"
                />
              </div>
              {pwError && (
                <p className="text-[11.5px]" style={{ color: "#dc2626" }}>
                  {pwError}
                </p>
              )}
            </div>
            <div className="flex justify-end">
              <Button
                variant="primary"
                size="sm"
                disabled={pwBusy || !curPw || !nextPw || !nextPwConfirm}
                onClick={() => void handleChangeMasterPassword()}
              >
                <Shield className="w-3.5 h-3.5 stroke-[1.4]" />
                {pwBusy ? "Updating..." : "Update Master Password"}
              </Button>
            </div>
          </div>
        )}

        {/* 3. Auto-Lock & Clipboard */}
        {section === "timers" && (
          <div className="space-y-4">
            <div>
              <label
                className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1.5"
                style={{ color: "var(--ink-muted)" }}
              >
                Auto-Lock Idle Timeout
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "5 min", val: 5 },
                  { label: "15 min", val: 15 },
                  { label: "30 min", val: 30 },
                  { label: "60 min", val: 60 },
                  { label: "Manual only", val: 0 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setAutoLockMin(opt.val)}
                    className="px-3 h-7 rounded-[2px] border font-mono-tech text-[11px] cursor-pointer"
                    style={{
                      borderColor:
                        autoLockMin === opt.val ? "var(--accent)" : "var(--rule)",
                      backgroundColor:
                        autoLockMin === opt.val
                          ? "var(--accent-soft)"
                          : "transparent",
                      color:
                        autoLockMin === opt.val
                          ? "var(--accent)"
                          : "var(--ink-secondary)",
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1.5"
                style={{ color: "var(--ink-muted)" }}
              >
                Clipboard Auto-Clear (Windows Win+V & Cloud Sync Always Excluded)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "15s", val: 15 },
                  { label: "25s", val: 25 },
                  { label: "45s", val: 45 },
                  { label: "60s", val: 60 },
                  { label: "Never", val: 0 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setClipClearSec(opt.val)}
                    className="px-3 h-7 rounded-[2px] border font-mono-tech text-[11px] cursor-pointer"
                    style={{
                      borderColor:
                        clipClearSec === opt.val ? "var(--accent)" : "var(--rule)",
                      backgroundColor:
                        clipClearSec === opt.val
                          ? "var(--accent-soft)"
                          : "transparent",
                      color:
                        clipClearSec === opt.val
                          ? "var(--accent)"
                          : "var(--ink-secondary)",
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                variant="primary"
                size="sm"
                disabled={savingTimers}
                onClick={() => void handleSaveTimers()}
              >
                {savingTimers ? "Saving..." : "Save Security Timers"}
              </Button>
            </div>
          </div>
        )}

        {/* 4. Danger Zone */}
        {section === "danger" && (
          <div className="space-y-3">
            <div
              className="p-3 border rounded-[2px] flex items-start gap-2.5"
              style={{
                borderColor: "rgba(220,38,38,0.45)",
                backgroundColor: "rgba(220,38,38,0.06)",
              }}
            >
              <AlertTriangle
                className="w-4 h-4 shrink-0 mt-0.5"
                style={{ color: "#dc2626" }}
              />
              <div className="text-[11.5px] leading-relaxed" style={{ color: "var(--ink-primary)" }}>
                Permanently deletes every encrypted login, API key, note, license, encrypted file blob, and recovery key in this Vault. This cannot be undone.
              </div>
            </div>
            <div>
              <label
                className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                Type WIPE VAULT to confirm
              </label>
              <Input
                className="w-full"
                value={wipeText}
                onChange={(e) => setWipeText(e.target.value)}
                placeholder="WIPE VAULT"
              />
              {wipeError && (
                <p className="text-[11.5px] mt-1" style={{ color: "#dc2626" }}>
                  {wipeError}
                </p>
              )}
            </div>
            <div className="flex justify-end">
              <Button
                variant="danger"
                size="sm"
                disabled={wipeBusy || wipeText.trim() !== "WIPE VAULT"}
                onClick={() => void handleWipe()}
              >
                <Trash2 className="w-3.5 h-3.5 stroke-[1.4]" />
                {wipeBusy ? "Wiping..." : "Permanently Wipe Vault"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ============================================================================
// New Encrypted Text File Modal
// ============================================================================

export function NewVaultTextFileModal({
  open,
  workspaceId,
  folders,
  defaultFolderId = "",
  onClose,
  onCreated,
  onToast,
}: {
  open: boolean;
  workspaceId: string;
  folders: VaultFolder[];
  defaultFolderId?: string;
  onClose: () => void;
  onCreated: (item: VaultItem) => void;
  onToast: (msg: string) => void;
}) {
  const [fileName, setFileName] = useState(".env.local");
  const [title, setTitle] = useState("");
  const [folderId, setFolderId] = useState(defaultFolderId);
  const [content, setContent] = useState("");
  const [notes, setNotes] = useState("");
  const [scopeToWorkspace, setScopeToWorkspace] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setFileName(".env.local");
      setTitle("");
      setFolderId(defaultFolderId);
      setContent("");
      setNotes("");
      setScopeToWorkspace(false);
    }
  }, [open, defaultFolderId]);

  const handleCreate = async () => {
    if (!fileName.trim()) {
      onToast("Enter a file name (e.g. .env.production or id_ed25519).");
      return;
    }
    setSaving(true);
    try {
      const item = await vaultCreateTextFile({
        fileName: fileName.trim(),
        content,
        workspaceId: scopeToWorkspace ? workspaceId : "",
        folderId,
        title: title.trim() || fileName.trim(),
        notes,
      });
      onCreated(item);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <Modal
      onClose={onClose}
      title="New Encrypted File"
      subtitle="ENCRYPTED DIRECTLY TO .ATELIER/VAULT_FILES"
      size="xl"
    >
      <div className="p-5 space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Filename
            </label>
            <Input
              className="w-full"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder=".env.production / id_ed25519 / secrets.json"
            />
          </div>
          <div>
            <label
              className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Display Title (optional)
            </label>
            <Input
              className="w-full"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Production Env Config"
            />
          </div>
        </div>

        {folders.length > 0 && (
          <div>
            <label
              className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Folder (optional)
            </label>
            <Dropdown
              variant="field"
              size="lg"
              value={folderId}
              options={[
                { value: "", label: "Unfiled (No Folder)" },
                ...folders.map((f) => ({ value: f.id, label: f.name })),
              ]}
              onChange={setFolderId}
              ariaLabel="Vault folder"
            />
          </div>
        )}

        <div>
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            File Contents
          </label>
          <Textarea
            rows={10}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Paste .env variables, SSH private key, certificate, or JSON config..."
            className="font-mono-tech text-[11.5px]"
          />
        </div>

        <div>
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            Notes (optional)
          </label>
          <Input
            className="w-full"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Where this file is used..."
          />
        </div>

        {workspaceId && (
          <label
            className="flex items-center gap-2 text-[11.5px] cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            <input
              type="checkbox"
              checked={scopeToWorkspace}
              onChange={(e) => setScopeToWorkspace(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Tag with active workspace
          </label>
        )}

        <div className="pt-2 border-t flex justify-end gap-2" style={{ borderColor: "var(--rule)" }}>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={saving || !fileName.trim()}
            onClick={() => void handleCreate()}
          >
            <FilePlus2 className="w-3.5 h-3.5 stroke-[1.4]" />
            {saving ? "Encrypting..." : "Encrypt & Save File"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ============================================================================
// Move / Copy Selected Workspace Files to Vault Modal (when Vault is locked/uninitialized)
// ============================================================================

export function VaultMoveUnlockModal({
  items,
  initialCopyMode,
  onClose,
  onOpenVault,
  onUnlockedAndMove,
}: {
  items: WorkspaceItem[];
  initialCopyMode: boolean;
  onClose: () => void;
  onOpenVault: () => void;
  onUnlockedAndMove: (items: WorkspaceItem[], copyMode: boolean) => Promise<void>;
}) {
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [copyMode, setCopyMode] = useState(initialCopyMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void vaultGetStatus()
      .then((s) => {
        if (active) setInitialized(s.initialized);
      })
      .catch(() => {
        if (active) setInitialized(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async () => {
    if (!password) return;
    setBusy(true);
    setError("");
    try {
      await vaultUnlock(password);
      setPassword("");
      await onUnlockedAndMove(items, copyMode);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      title={copyMode ? "Copy to Vault" : "Move to Vault"}
      subtitle={`${items.length} ${items.length === 1 ? "FILE" : "FILES"} · E2EE`}
      size="md"
    >
      <div className="p-5 space-y-4">
        {/* File preview list */}
        <div
          className="p-2.5 border rounded-[2px] max-h-[120px] overflow-y-auto space-y-1"
          style={{
            backgroundColor: "var(--bg-base)",
            borderColor: "var(--rule)",
          }}
        >
          {items.map((it) => (
            <div
              key={it.id}
              className="flex items-center justify-between gap-2 font-mono-tech text-[11px]"
            >
              <span
                className="flex items-center gap-1.5 truncate"
                style={{ color: "var(--ink-primary)" }}
              >
                <FileLock2
                  className="w-3 h-3 shrink-0"
                  style={{ color: "var(--accent)" }}
                />
                <span className="truncate">{it.name}</span>
              </span>
              <span className="shrink-0" style={{ color: "var(--ink-faint)" }}>
                {it.sizeLabel}
              </span>
            </div>
          ))}
        </div>

        {initialized === null ? (
          <div
            className="py-4 text-center font-mono-tech text-[11px]"
            style={{ color: "var(--ink-faint)" }}
          >
            CHECKING VAULT STATUS...
          </div>
        ) : !initialized ? (
          <div className="space-y-3">
            <p className="text-[12px] leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
              Your Atelier Vault hasn&apos;t been initialized yet. Set up your Master Password and download your Recovery Kit first, then move files into Vault.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenVault();
                }}
              >
                <Shield className="w-3.5 h-3.5 stroke-[1.4]" />
                Set Up Vault
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Unlock Vault with Master Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {showPw ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  {showPw ? "Hide" : "Show"}
                </button>
              </div>
              <Input
                className="w-full"
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter Master Password"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleSubmit();
                }}
              />
              {error && (
                <p className="text-[11.5px] mt-1.5" style={{ color: "#dc2626" }}>
                  {error}
                </p>
              )}
            </div>

            <label
              className="flex items-center gap-2 text-[11.5px] cursor-pointer select-none"
              style={{ color: "var(--ink-secondary)" }}
            >
              <input
                type="checkbox"
                checked={!copyMode}
                onChange={(e) => setCopyMode(!e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>Remove original plaintext file from workspace after encrypting</span>
            </label>

            <div
              className="pt-2 border-t flex items-center justify-end gap-2"
              style={{ borderColor: "var(--rule)" }}
            >
              <Button variant="ghost" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={busy || !password}
                onClick={() => void handleSubmit()}
              >
                {copyMode ? (
                  <Lock className="w-3.5 h-3.5 stroke-[1.4]" />
                ) : (
                  <LockOpen className="w-3.5 h-3.5 stroke-[1.4]" />
                )}
                {busy
                  ? "Encrypting..."
                  : copyMode
                  ? "Unlock & Copy to Vault"
                  : "Unlock & Move to Vault"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
