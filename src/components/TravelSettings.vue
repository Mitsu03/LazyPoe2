<script setup lang="ts">
// Options → Price check: the user's trade-site login (POESESSID), for the searches, sent to the backend
// once: it never comes back, and the field then only shows ******. Then Travel to a seller's hideout,
// a choice apart: off until the box under its warning is ticked; turned off, the login stays.
import { ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import AppIcon from "./AppIcon.vue";
import TravelInfo from "./TravelInfo.vue";
import { t } from "../i18n";
import { loginDoubted, loginStopped, travelState, watchTravel, type TravelStatus } from "../travel";
import { LOGIN_CHANGED, LOGIN_DOUBT, LOGIN_ENDS, LOGIN_ENDS_URL, LOGIN_LASTS, LOGIN_LASTS_URL, LOGIN_STOPPED, LOGIN_RISK, LOGIN_SECRET, LOGIN_USE, TRAVEL_ACCEPT, TRAVEL_WARNING } from "../travel-info";

watchTravel();
const accepted = ref(false);
const editing = ref(false);
const input = ref("");
const message = ref("");
/** Said under the choice it is about. */
const about = ref<"login" | "travel">("login");
const showGuide = ref(false);
const busy = ref(false);
const openSite = () => openUrl("https://www.pathofexile.com/my-account");

async function run(what: "login" | "travel", action: () => Promise<TravelStatus>, done: string) {
  if (busy.value) return;
  about.value = what;
  busy.value = true;
  message.value = "";
  try {
    Object.assign(travelState, await action());
    message.value = t(done);
    editing.value = false;
  } catch (e) {
    message.value = t(String(e));
  } finally {
    // Never left in the window, saved or not.
    input.value = "";
    accepted.value = false;
    busy.value = false;
  }
}
const turnOn = () => run("travel", () => invoke<TravelStatus>("travel_turn_on", { accepted: accepted.value }), travelState.login ? "Travel to hideout is on." : "Travel to hideout is on. It also needs your login, above.");
const turnOff = () => run("travel", () => invoke<TravelStatus>("travel_turn_off"), "Travel to hideout is off. A saved login stays, for your searches.");
const signIn = () => run("login", () => invoke<TravelStatus>("travel_sign_in", { id: input.value }), "Login saved on this PC.");
const tryAgain = () => run("login", () => invoke<TravelStatus>("travel_login_again"), "Your next search will try this login again.");
const signOut = () => run("login", () => invoke<TravelStatus>("travel_sign_out"), "Login deleted from this PC. Travel to hideout is off.");
</script>

<template>
  <div class="travel-settings">
    <p class="name">{{ t("Trade-site login") }}</p>
    <p class="help">{{ t(LOGIN_USE) }}</p>
    <div class="note-warn before-login">
      <p>{{ t(LOGIN_SECRET) }}</p>
      <p>{{ t(LOGIN_RISK) }}</p>
    </div>
    <!-- What the searches do now, whatever is on. -->
    <p class="searches-state" :class="{ stopped: loginStopped() }" role="status">{{ loginStopped() ? t(LOGIN_STOPPED) : !travelState.login ? t("Searches: without an account.") : travelState.state === "recognised" ? t("Searches: with your account, recognised by the trade site.") : t("Searches: with your account.") }}</p>
    <div v-if="loginStopped()" class="row">
      <p class="help">{{ t(LOGIN_CHANGED) }}</p>
      <button class="login-again" :disabled="busy" @click="tryAgain">{{ t("Try this login again") }}</button>
    </div>
    <p v-else-if="loginDoubted()" class="help">{{ t(LOGIN_DOUBT) }}</p>
    <div class="row login-row">
      <template v-if="travelState.login && !editing">
        <input class="secret" type="text" value="******" readonly :aria-label="t('Trade-site login')" />
        <button :disabled="busy" @click="editing = true">{{ t("Change") }}</button>
        <button class="sign-out" :disabled="busy" @click="signOut">{{ t("Sign out") }}</button>
      </template>
      <template v-else>
        <input v-model="input" class="secret" type="password" placeholder="POESESSID" :aria-label="t('Trade-site login')" autocomplete="off" spellcheck="false" @keydown.enter="signIn" />
        <button class="sign-in" :disabled="!input.trim() || busy" @click="signIn">{{ t("Save") }}</button>
        <button v-if="editing" @click="editing = false; input = ''">{{ t("Cancel") }}</button>
      </template>
      <button class="link" :aria-expanded="showGuide" @click="showGuide = !showGuide">{{ t("Where do I find it?") }}</button>
    </div>
    <ol v-if="showGuide" class="guide">
      <li>
        {{ t("In your browser, open pathofexile.com and log in.") }}
        <button class="link" @click="openSite">{{ t("Open pathofexile.com") }} <AppIcon name="external-link" /></button>
      </li>
      <li>{{ t("Press F12 to open the developer tools.") }}</li>
      <li>{{ t("Chrome, Edge, Opera, Brave: tab Application → Cookies → https://www.pathofexile.com. Firefox: tab Storage → Cookies → https://www.pathofexile.com.") }}</li>
      <li>{{ t("Find the line named POESESSID and copy its value (32 letters and digits).") }}</li>
      <li>{{ t("Paste it here and click Save. Your next search goes with your account.") }}</li>
    </ol>
    <p v-if="message && about === 'login'" class="message" role="status">{{ message }}</p>
    <p class="help">{{ t("Logging out of the website makes this login stop working.") }}</p>
    <p class="help">{{ t(LOGIN_ENDS) }} <button class="link" @click="openUrl(LOGIN_ENDS_URL)">{{ t("GGG's post") }} <AppIcon name="external-link" /></button></p>
    <p class="help">{{ t(LOGIN_LASTS) }} <button class="link" @click="openUrl(LOGIN_LASTS_URL)">{{ t("The player's post") }} <AppIcon name="external-link" /></button></p>

    <p class="name travel-name">{{ t("Travel to a seller's hideout") }} <span class="state" :class="{ on: travelState.on }">{{ travelState.on ? t("Turned on") : t("Turned off") }}</span></p>
    <p class="help">{{ t("Adds a house button next to the offers: one click takes your character to the seller's hideout. Off unless you turn it on.") }}</p>

    <div class="note-bad danger">
      <p class="rule">{{ t(TRAVEL_WARNING) }}</p>
      <p>{{ t("It also needs your trade-site login, above.") }}</p>
      <template v-if="!travelState.on">
        <label class="accept"><input v-model="accepted" type="checkbox" /> <span>{{ t(TRAVEL_ACCEPT) }}</span></label>
        <button class="turn-on" :disabled="!accepted || busy" @click="turnOn">{{ t("Turn on") }}</button>
      </template>
      <button v-else class="turn-off" :disabled="busy" @click="turnOff">{{ t("Turn off") }}</button>
    </div>
    <p v-if="message && about === 'travel'" class="message" role="status">{{ message }}</p>
    <TravelInfo />
  </div>
</template>

<style scoped>
.travel-settings { margin-top: 0.8em; }
.before-login p, .before-login { font-weight: 400; }
.before-login { font-size: calc(var(--u) * 0.93); }
.before-login p { margin: 0.2em 0; }
.travel-name { margin-top: 1em; }
.state { margin-left: 0.3em; padding: 0 0.45em; border: 1px solid var(--line2); border-radius: 0.4em; color: var(--text2); font-size: 0.85em; }
.state.on { background: var(--bad-pane); border-color: var(--bad-line); color: var(--bad-text); }
.searches-state { margin: 0.4em 0; color: var(--text2); font-weight: 600; }
.searches-state.stopped { color: var(--warn); }
.secret { width: 16em; font-family: monospace; }
.danger { font-weight: 400; font-size: calc(var(--u) * 0.93); }
.danger p { margin: 0.25em 0 0.4em; }
.danger .rule { font-weight: 700; }
.danger button { background: var(--field); color: var(--text); box-shadow: inset 0 0 0 1px var(--bad-line); }
.danger button:disabled { color: var(--bad); background: transparent; }
.accept { display: flex; align-items: flex-start; gap: 0.5em; margin: 0.4em 0 0.5em; font-weight: 600; cursor: pointer; }
.guide { font-size: calc(var(--u) * 0.9); margin: 0.4em 0; padding-left: 1.4em; }
.guide li { margin: 0.2em 0; }
</style>
