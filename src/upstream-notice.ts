// Fork only: tells when the original project (andyanthoine/LazyPoe2) has a newer version.
// A notice, never an update: installing the official build would replace the fork's features,
// so the fork is synced with upstream instead (see CLAUDE.md). Nothing here touches the updater.

import { reactive } from "vue";
import { getVersion } from "@tauri-apps/api/app";
import { debugLog } from "./debug";

/** Upstream's main branch: the version a sync would bring. raw.githubusercontent.com is allowed by the CSP. */
const UPSTREAM_PACKAGE = "https://raw.githubusercontent.com/andyanthoine/LazyPoe2/main/package.json";
export const UPSTREAM_RELEASES = "https://github.com/andyanthoine/LazyPoe2/releases";

export const upstreamNotice = reactive({
  /** Upstream's version, when newer than the running one. */
  version: null as string | null,
  current: "",
  dismissed: false,
});

/** True when `a` is a newer version than `b` (numeric, part by part: 0.3.28 > 0.3.9). */
export function isNewer(a: string, b: string): boolean {
  const parts = (v: string) => v.trim().replace(/^v/, "").split(/[.+-]/).slice(0, 3).map((p) => parseInt(p, 10) || 0);
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < 3; i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
}

/** At startup: compares the running version with upstream's. Failures stay silent (logged). */
export async function checkUpstreamVersion(): Promise<void> {
  try {
    const [current, response] = await Promise.all([getVersion(), fetch(UPSTREAM_PACKAGE, { cache: "no-store" })]);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const upstream = String((await response.json()).version ?? "");
    upstreamNotice.current = current;
    upstreamNotice.version = upstream && isNewer(upstream, current) ? upstream : null;
    debugLog(`upstream: running ${current}, original project ${upstream || "?"}`);
  } catch (e) {
    debugLog(`upstream: version check failed: ${e}`);
  }
}
