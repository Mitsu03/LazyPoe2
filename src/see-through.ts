// The numbers the stylesheets need (theme.css), worked out here: older WebView2 can't mix colours itself.

/** How solid the overlay's backgrounds are, from 0 to 1 (Options > Overlay > Background opacity). */
export function glassOf(opacity: number | undefined): number {
  const value = typeof opacity === "number" && Number.isFinite(opacity) ? opacity : 0.95;
  return Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
}

/** The item's colour for the header (#rrggbb), as the three channels its style mixes. */
export function tintOf(color: string | undefined): Record<string, string> {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return {};
  const [r, g, b] = [1, 3, 5].map((i) => String(parseInt(color.slice(i, i + 2), 16)));
  return { "--tint-r": r!, "--tint-g": g!, "--tint-b": b! };
}
