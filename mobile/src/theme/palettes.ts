export const baseTheme = {
  radius: 16,
  spacing: (n: number) => n * 8,
};

export const darkColors = {
  bg: "#0f172a",
  surface: "#1e293b",
  surfaceAlt: "#334155",
  text: "#f8fafc",
  textMuted: "#94a3b8",
  primary: "#2563eb",
  primaryText: "#ffffff",
  success: "#22c55e",
  danger: "#ef4444",
  border: "#334155",
};

export const lightColors = {
  bg: "#f1f5f9",
  surface: "#ffffff",
  surfaceAlt: "#e2e8f0",
  text: "#0f172a",
  textMuted: "#64748b",
  primary: "#2563eb",
  primaryText: "#ffffff",
  success: "#16a34a",
  danger: "#dc2626",
  border: "#cbd5e1",
};

export type ThemeColors = typeof darkColors;

export type AppTheme = typeof baseTheme & { colors: ThemeColors };

export const darkTheme: AppTheme = { ...baseTheme, colors: darkColors };
export const lightTheme: AppTheme = { ...baseTheme, colors: lightColors };

/** @deprecated Use useTheme() for appearance-aware styling. */
export const theme = darkTheme;
