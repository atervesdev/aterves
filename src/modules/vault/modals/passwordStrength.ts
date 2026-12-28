export interface PasswordStrengthResult {
  score: number; // 0..4
  label: string;
  color: string;
}

export function evaluatePasswordStrength(pw: string): PasswordStrengthResult {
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
