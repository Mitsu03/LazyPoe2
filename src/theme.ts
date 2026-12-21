/** Missing and unsupported settings use the main theme. */
export function normalizeTheme(value: unknown): "minimal" | "amethyst" {
  return value === "minimal" ? value : "amethyst";
}
export function applyTheme(value: unknown) {
  const theme = normalizeTheme(value);
  if (theme === "minimal") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}
