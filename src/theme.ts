/** Unknown or old settings always retain the Original appearance. */
export function normalizeTheme(value: unknown): "original" | "obsidian" {
  return value === "obsidian" ? value : "original";
}
export function applyTheme(value: unknown) {
  const theme = normalizeTheme(value);
  if (theme === "original") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}
