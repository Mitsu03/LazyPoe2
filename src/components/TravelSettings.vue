<script setup lang="ts">
// Options → Price check → Travel to a seller's hideout: off until the box under the warning is
// ticked. Then the user's trade-site login (POESESSID): sent to the backend once, it never comes
// back, and the field then only shows ******.
import { ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import AppIcon from "./AppIcon.vue";
import TravelInfo from "./TravelInfo.vue";
import { t } from "../i18n";
import { travelState, watchTravel, type TravelStatus } from "../travel";
import { TRAVEL_ACCEPT, TRAVEL_WARNING } from "../travel-info";

watchTravel();
const accepted = ref(false);
const editing = ref(false);
const input = ref("");
const message = ref("");
const showGuide = ref(false);
const busy = ref(false);
const openSite = () => openUrl("https://www.pathofexile.com/my-account");

async function run(action: () => Promise<TravelStatus>, done: string) {
  if (busy.value) return;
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
const turnOn = () => run(() => invoke<TravelStatus>("travel_turn_on", { accepted: accepted.value }), "Travel to hideout is on. It also needs your login, above.");
const turnOff = () => run(() => invoke<TravelStatus>("travel_turn_off"), "Travel to hideout is off, and your login is deleted from this PC.");
const signIn = () => run(() => invoke<TravelStatus>("travel_sign_in", { id: input.value }), "Login saved on this PC.");
const signOut = () => run(() => invoke<TravelStatus>("travel_sign_out"), "Login deleted from this PC.");
</script>

<template>
  <div class="travel-settings">
    <p class="name">{{ t("Travel to a seller's hideout") }} <span class="state" :class="{ on: travelState.on }">{{ travelState.on ? t("Turned on") : t("Turned off") }}</span></p>
    <p class="help">{{ t("Adds a house button next to the offers: one click takes your character to the seller's hideout. Off unless you turn it on.") }}</p>

    <div class="danger">
      <p class="rule">{{ t(TRAVEL_WARNING) }}</p>
      <p>{{ t("It needs your login to the Path of Exile website (POESESSID). Anyone who has it is logged in as you: never share it, never post it.") }}</p>
      <template v-if="!travelState.on">
        <label class="accept"><input v-model="accepted" type="checkbox" /> <span>{{ t(TRAVEL_ACCEPT) }}</span></label>
        <button class="turn-on" :disabled="!accepted || busy" @click="turnOn">{{ t("Turn on") }}</button>
      </template>
      <button v-else class="turn-off" :disabled="busy" @click="turnOff">{{ t("Turn off and delete my login") }}</button>
    </div>
    <TravelInfo />

    <template v-if="travelState.on">
      <div class="row">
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
        <li>{{ t("Paste it here and click Save. The house buttons work from your next search.") }}</li>
      </ol>
      <p class="help">{{ t("Logging out of the website makes this login stop working.") }}</p>
    </template>
    <p v-if="message" class="message" role="status">{{ message }}</p>
  </div>
</template>

<style scoped>
.travel-settings { margin-top: 0.8rem; }
.name { color: #e8e2d0; margin: 0.3rem 0; }
.state { margin-left: 0.3rem; padding: 0 0.4rem; border: 1px solid #3a342a; border-radius: 3px; color: #a59e8a; font-size: 0.8em; }
.state.on { color: #ff8a7a; border-color: #a8433a; }
.row { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.5rem; }
input[type="text"], input[type="password"] { background: #17140f; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 4px; padding: 0.25rem 0.45rem; font: inherit; }
.secret { width: 16rem; max-width: 100%; box-sizing: border-box; font-family: monospace; }
button { background: #1e1a15; color: #c9c2ad; border: 1px solid #3a342a; border-radius: 4px; padding: 0.2rem 0.6rem; cursor: pointer; font: inherit; }
button:disabled { opacity: 0.5; cursor: default; }
button.link { background: none; border: none; color: #2fd6a6; text-decoration: underline; padding: 0; }
.danger { border: 1px solid #a8433a; background: #2a1512; border-radius: 4px; padding: 0.4rem 0.7rem 0.6rem; color: #e8c8c0; font-size: 0.9em; }
.danger p { margin: 0.25rem 0 0.4rem; }
.danger .rule { color: #ff8a7a; font-weight: 600; }
.accept { display: flex; align-items: flex-start; gap: 0.5rem; margin: 0.4rem 0 0.5rem; color: #e8e2d0; cursor: pointer; }
.accept input { flex: none; margin-top: 0.2em; }
.help { color: #8a8170; font-size: 0.85em; margin: 0.2rem 0 0.5rem; }
.message { color: #c9c2ad; font-size: 0.85em; margin: 0.3rem 0; }
.guide { color: #c9c2ad; font-size: 0.85em; margin: 0.4rem 0; padding-left: 1.3rem; }
.guide li { margin: 0.15rem 0; }
</style>
