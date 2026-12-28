// Fork only: tells when the original project (andyanthoine/LazyPoe2) has a newer version.
// A notice, never an update: installing the official build would replace the fork's features,
// so the fork is synced with upstream instead (see CLAUDE.md). Nothing here touches the updater.
//
// The app starts hidden and is mostly used through the overlay, so the main window alone would
// never be seen: it does the checking (hidden or not) and remembers the result, and every window
// shows it (localStorage is shared, and its "storage" event reaches the other windows).

import { computed, reactive } from "vue";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { getSettings } from "./settings";
import { logMessage } from "./updates";

/** Upstream's main branch: the version a sync would bring. raw.githubusercontent.com is allowed by the CSP. */
const UPSTREAM_PACKAGE = "https://raw.githubusercontent.com/andyanthoine/LazyPoe2/main/package.json";
export const UPSTREAM_RELEASES = "https://github.com/andyanthoine/LazyPoe2/releases";

/** The version found, with the running one. */
const FOUND_KEY = "fork-upstream-found";
/** The version whose notice was closed: quiet until a newer one. */
const HIDDEN_KEY = "fork-upstream-hidden";
/** The version Windows was asked to notify: once each, restarts included. */
const NOTIFIED_KEY = "fork-upstream-notified";
/** A check that worked is repeated after this long, a failed one at the next tick. */
export const CHECK_EVERY = 3 * 60 * 60 * 1000;
export const TICK = 10 * 60 * 1000;

const state = reactive({ version: "", current: "", hidden: "" });

/** What the notice says; null when there is nothing to tell. */
export const upstreamNotice = computed(() =>
  state.version && state.version !== state.hidden ? { version: state.version, current: state.current } : null,
);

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

function readStored() {
  try {
    const found = JSON.parse(localStorage.getItem(FOUND_KEY) ?? "null");
    state.version = typeof found?.version === "string" ? found.version : "";
    state.current = typeof found?.current === "string" ? found.current : "";
    state.hidden = localStorage.getItem(HIDDEN_KEY) ?? "";
  } catch {
    state.version = "";
  }
}

/** Every window that shows the notice: what was found, then each change made by another window. */
export function followUpstreamNotice(): () => void {
  readStored();
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === FOUND_KEY || event.key === HIDDEN_KEY) readStored();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

export function hideUpstreamNotice() {
  state.hidden = state.version;
  localStorage.setItem(HIDDEN_KEY, state.version);
}

function remember(version: string, current: string) {
  if (version) localStorage.setItem(FOUND_KEY, JSON.stringify({ version, current }));
  else localStorage.removeItem(FOUND_KEY);
  readStored();
}

let lastLogged = "";
/** In the log file, once: a check that fails every ten minutes offline writes one line. */
function logOnce(message: string) {
  if (message === lastLogged) return;
  lastLogged = message;
  logMessage(message);
}

/** A Windows notification (fork_notify.rs), for who has no window of the app open. */
async function notifyOnce(version: string, current: string) {
  if (version === state.hidden || localStorage.getItem(NOTIFIED_KEY) === version) return;
  try {
    await invoke("notify_upstream", { version, current });
    localStorage.setItem(NOTIFIED_KEY, version);
  } catch (e) {
    logMessage(`Original project: Windows notification not shown: ${e}`);
  }
}

/** Compares the running version with upstream's. True when the check worked. */
export async function checkUpstreamVersion(): Promise<boolean> {
  try {
    const current = await getVersion();
    // Found by an older build, before a sync: gone even if the check below fails.
    if (state.version && !isNewer(state.version, current)) remember("", current);
    const response = await fetch(UPSTREAM_PACKAGE, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const upstream = String((await response.json()).version ?? "");
    if (!upstream) throw new Error("no version");
    const newer = isNewer(upstream, current);
    remember(newer ? upstream : "", current);
    logOnce(`Original project: ${upstream}, this fork: ${current}${newer ? " (newer version out)" : ""}.`);
    if (newer) await notifyOnce(upstream, current);
    return true;
  } catch (e) {
    logOnce(`Original project: version check failed: ${e}`);
    return false;
  }
}

/** Main window only: checks at the start, then every few hours while the app runs. */
export function watchUpstreamVersion(): () => void {
  let due = 0;
  let busy = false;
  const tick = async () => {
    if (busy || Date.now() < due) return;
    busy = true;
    try {
      // Same switch as the update check ("Check for updates" in the options).
      if (!(await getSettings()).checkUpdates) remember("", "");
      else if (await checkUpstreamVersion()) due = Date.now() + CHECK_EVERY;
    } catch {
      // No settings (plain browser): tried again at the next tick.
    } finally {
      busy = false;
    }
  };
  tick();
  const timer = setInterval(tick, TICK);
  return () => clearInterval(timer);
}
