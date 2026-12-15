<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import { applyLanguage, t } from "../i18n";
import { debugState, watchDebugState } from "../debug";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import ItemView from "../components/ItemView.vue";
import ShortcutSettings from "../components/ShortcutSettings.vue";
import CurrencySettings from "../components/CurrencySettings.vue";
import PriceSettings from "../components/PriceSettings.vue";
import TitleBar from "../components/TitleBar.vue";
import AboutSettings from "../components/AboutSettings.vue";
import WindowSettings from "../components/WindowSettings.vue";
import OverlaySettings from "../components/OverlaySettings.vue";
import ExperimentalSettings from "../components/ExperimentalSettings.vue";
import DonateBar from "../components/DonateBar.vue";
import CrashDialog from "../components/CrashDialog.vue";
import { invoke } from "@tauri-apps/api/core";
import { dailyUpdateCheck, installUpdate, updateState } from "../updates";
import { applyTextColors, getSettings, type Settings } from "../settings";
import { refreshPrices } from "../prices";
import type { ParsedItem } from "../item/parser";
import type { ItemCopyEvent } from "../events";
import { modDataVersion, readItem, refreshModData } from "../mod-data";

const item = ref<ParsedItem | null>(null);
// Each item shown: prices refreshed if they're over an hour old (one request at most).
watch(item, () => {
  if (settings.value?.prices) refreshPrices(settings.value.prices);
});
const error = ref<string | null>(null);
const pasted = ref("");
const settings = ref<Settings | null>(null);
/** Options view (gear button in the title bar) instead of the item tester. */
const optionsOpen = ref(false);
watch(() => settings.value?.language, applyLanguage, { immediate: true });
watch(() => settings.value?.textColors, applyTextColors, { immediate: true, deep: true });
/** Donors don't see the donate bar. */
const supporter = ref(true);
/** "I have a code" in the donate bar: options open on the donor code form. */
const enterCode = ref(false);
const refreshSupporter = async () => (supporter.value = await invoke<boolean>("supporter_status"));
function openCodeForm() {
  enterCode.value = true;
  optionsOpen.value = true;
}

function showItem(text: string) {
  item.value = readItem(text);
  optionsOpen.value = false;
  error.value = item.value ? null : t("This text is not a Path of Exile 2 item.");
}

let unlisten: UnlistenFn | undefined;
let unlistenSettings: UnlistenFn | undefined;
let unlistenOptions: UnlistenFn | undefined;
onMounted(async () => {
  watchDebugState();
  try {
    settings.value = await getSettings();
    dailyUpdateCheck();
    refreshPrices(settings.value.prices);
    refreshModData();
    refreshSupporter();
    unlistenSettings = await listen<Settings>("settings-changed", ({ payload }) => {
      settings.value = payload;
      refreshSupporter();
      refreshPrices(payload.prices);
    });
    unlistenOptions = await listen("open-options", () => {
      optionsOpen.value = true;
      enterCode.value = false;
    });
    unlisten = await listen<ItemCopyEvent>("item-copy", ({ payload }) => {
      if (payload.status === "copied") showItem(payload.text);
      else error.value = payload.error;
    });
  } catch {
    // Running in a plain browser (frontend development): no Tauri events.
  }
});
onUnmounted(() => {
  unlisten?.();
  unlistenSettings?.();
  unlistenOptions?.();
});
</script>

<template>
  <div class="window">
  <TitleBar :options-open="optionsOpen" @toggle-options="optionsOpen = !optionsOpen; enterCode = false" />
  <main class="container">
    <div v-if="debugState.recording" class="recording-banner">
      <span class="dot"></span> {{ t("Recording a problem") }}
      <button @click="optionsOpen = true">{{ t("Options") }}</button>
    </div>
    <div v-if="updateState.available" class="update-banner">
      {{ t("LazyPoe2 {version} is available.", { version: updateState.available.version }) }}
      <button v-if="updateState.progress === null" @click="installUpdate">{{ t("Install and restart") }}</button>
      <span v-else>{{ t("Downloading… {percent}%", { percent: updateState.progress }) }}</span>
    </div>
    <template v-if="optionsOpen">
      <h1 class="options-title">{{ t("Options") }}</h1>
      <ShortcutSettings />
      <WindowSettings />
      <OverlaySettings />
      <CurrencySettings />
      <PriceSettings />
      <ExperimentalSettings />
      <AboutSettings :start-unlock="enterCode" />
    </template>
    <template v-else>
    <p class="hint">
      {{
        t(
          "Hover an item in Path of Exile 2 and press the mod check shortcut. The overlay closes when you click next to it, move the mouse away (hold the keep-open key or the shortcut to prevent it), use the close shortcut, or leave the game. With the “stays open” mod check, moving the mouse away doesn't close it. Pin it to keep it open, move it and resize it.",
        )
      }}
    </p>
    <p class="hint">{{ t("Mod data: RePoE PoE2 {version} ({date})", { version: modDataVersion.version, date: modDataVersion.date }) }}</p>

    <p v-if="error" class="error">{{ error }}</p>
    <ItemView v-if="item" :item="item" currency-bar :default-currencies="settings?.defaultCurrencies" :show-chances="settings?.showChances"
      :price-units="settings?.prices?.enabled ? settings.prices.units : []" />

    <details class="debug">
      <summary>{{ t("Test without the game: paste item text") }}</summary>
      <textarea v-model="pasted" rows="10" :placeholder="t('Paste the text copied with Ctrl+Alt+C')"></textarea>
      <button @click="showItem(pasted)">{{ t("Parse") }}</button>
    </details>
    </template>
  </main>
  <DonateBar v-if="!supporter" @enter-code="openCodeForm" />
  <CrashDialog />
  </div>
</template>

<style scoped>
/* The title bar stays put; only the content scrolls. */
.window { display: flex; flex-direction: column; height: 100vh; border: 1px solid #2a251e; box-sizing: border-box; }
.container { flex: 1; overflow-y: auto; padding: 1rem 1.5rem; }
.hint { color: #a59d8a; margin: 0 0 0.4rem; }
.recording-banner {
  display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.6rem; padding: 0.35rem 0.7rem;
  border: 1px solid #e0574a; background: #2a1210; color: #ff8a7e; border-radius: 4px;
}
.recording-banner button { margin-left: auto; background: #3a1512; color: #ff8a7e; border: 1px solid #e0574a; padding: 0.1rem 0.6rem; cursor: pointer; }
.recording-banner .dot { width: 0.6em; height: 0.6em; border-radius: 50%; background: #ff4b3e; animation: blink 1.2s infinite; }
@keyframes blink { 50% { opacity: 0.25; } }
.update-banner {
  display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.6rem; padding: 0.4rem 0.7rem;
  border: 1px solid #2fd6a6; border-radius: 4px; background: #10302a; color: #e8e2d0;
}
.update-banner button { background: #2fd6a6; color: #0f0d0a; border: none; padding: 0.2rem 0.7rem; cursor: pointer; }
.error { color: #e07a5f; }
.options-title { font-size: 1.25rem; color: #d8b36a; margin: 0 0 0.4rem; }
.debug { margin-top: 1.5rem; color: #a59d8a; }
.debug textarea { width: 100%; margin: 0.5rem 0; background: #1e1a15; color: #e8e2d0; border: 1px solid #3a342a; }
.debug button { background: #3a342a; color: #e8e2d0; border: 1px solid #6b604c; padding: 0.3rem 0.8rem; cursor: pointer; }
</style>
