// The trade-site login saved or not, and travel to a seller's hideout, for the lists of offers: whether
// the user turned it on (apart from the login, which the searches use on their own), and the one
// request a click on the house button sends (trade_travel in trade.rs, which also refuses a second
// one while the first is answered). Nothing here sends it by itself.

import { reactive, ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { t } from "./i18n";

export interface TravelStatus {
  /** Travel turned on, whether a login is saved or not. */
  on: boolean;
  /** Whether a trade-site login is saved (its value never comes here). */
  login: boolean;
  /** What the trade site made of it: "ignored" (it answers as if there were none) and "refused" aren't sent for now. */
  state: "unknown" | "recognised" | "ignored" | "refused";
  /** Still sent, but the site's last answers didn't show the account. */
  doubt: boolean;
}

export const travelState = reactive<TravelStatus>({ on: false, login: false, state: "unknown", doubt: false });
/** The site no longer knows the saved login: the searches go without it, until it is tried again (trade_login.rs). */
export const loginStopped = () => travelState.login && (travelState.state === "ignored" || travelState.state === "refused");
/** Not sure yet, and the login is still used. */
export const loginDoubted = () => travelState.login && !loginStopped() && travelState.doubt;
/** The login already saved goes with the user's next search. Nothing is sent here. */
export const loginAgain = () => invoke<TravelStatus>("travel_login_again").then((s) => Object.assign(travelState, s));
/** A travel of this window is waiting for its answer: every house button waits. */
export const travelling = ref(false);

let started = false;
/** Follows Options → Price check (each window asks once; the buttons then come and go at once). */
export function watchTravel(): void {
  if (started) return;
  started = true;
  invoke<TravelStatus>("travel_status").then((s) => Object.assign(travelState, s)).catch(() => {});
  listen<TravelStatus>("travel-changed", ({ payload }) => Object.assign(travelState, payload)).catch(() => {});
}

/** What went wrong with a travel, as the user reads it. */
export function travelError(e: unknown): string {
  const text = String(e);
  const wait = /^wait:(\d+)/.exec(text);
  return wait ? t("The trade site asks to wait: nothing more is sent for {secs} s.", { secs: wait[1] }) : t(text);
}

/** One click, one request. True once the site accepted it; otherwise `failed` gets why. */
export async function travelTo(ticket: string | undefined, failed: (text: string) => void): Promise<boolean> {
  if (!travelState.on || travelling.value) return false;
  if (!travelState.login) {
    failed(t("To travel to hideouts from here, add your pathofexile.com login in Options → Price check."));
    return false;
  }
  if (!ticket) {
    failed(t("This offer has no travel ticket: open it on the trade site."));
    return false;
  }
  travelling.value = true;
  try {
    await invoke("trade_travel", { token: ticket });
  } catch (e) {
    failed(travelError(e));
    return false;
  } finally {
    travelling.value = false;
  }
  // On the way: the overlay steps aside.
  await invoke("hide_overlay").catch(() => {});
  return true;
}
