<script setup lang="ts">
import AppIcon from "../components/AppIcon.vue";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { applyLanguage, t } from "../i18n";
import { debugState, watchDebugState } from "../debug";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import OptionsPanel from "../components/OptionsPanel.vue";
import ItemView from "../components/ItemView.vue";
import { scoreSkipped, type ItemRules } from "../item/item-rules";
import TitleBar from "../components/TitleBar.vue";
import DonateBar from "../components/DonateBar.vue";
import GggNotice from "../components/GggNotice.vue";
import CrashDialog from "../components/CrashDialog.vue";
import WhatsNew from "../components/WhatsNew.vue";
import HelpGuide from "../components/HelpGuide.vue";
import HelpPage from "../components/HelpPage.vue";
import CraftPlanner from "../components/CraftPlanner.vue";
import UpstreamNotice from "../components/UpstreamNotice.vue";
import { targetFromItem, type CraftTarget } from "../craft/target";
import NotepadPanel from "../components/NotepadPanel.vue";
import { createPlayedReturn } from "../wealth/played-return";
import WealthPanel from "../components/WealthPanel.vue";
import SpanishNote from "../components/SpanishNote.vue";
import { invoke } from "@tauri-apps/api/core";
import { onPageScale, pageScale } from "../page-scale";
import { dailyUpdateCheck, installUpdate, updateState } from "../updates";
import { applyStrikeRemoved, applyTextColors, getSettings, saveSettings, type Settings } from "../settings";
import { prices, refreshPrices } from "../prices";
import { followLeague } from "../league";
import { marketName } from "../item/market";
import MarketView from "../components/MarketView.vue";
import type { ParsedItem } from "../item/parser";
import type { ItemCopyEvent } from "../events";
import { modData, modDataVersion, readItem, refreshModData } from "../mod-data";
import { profileRules, saveProfileRules } from "../profiles";

const item = ref<ParsedItem | null>(null);
// Each item shown: prices refreshed if they're over an hour old (one request at most).
watch(item, () => {
  if (settings.value?.prices) refreshPrices(settings.value.prices);
});
/** Currency, runes, essences…: their price (as in the overlay), not the crafting view. */
const market = computed(() => (item.value ? marketName(item.value, modData, prices.snapshot?.values) : undefined));
const error = ref<string | null>(null);
const pasted = ref("");
const settings = ref<Settings | null>(null);
/** Options view (gear button in the title bar) instead of the item tester. */
const optionsOpen = ref(false);
/** The league of the prices, as in the overlay: "" while unknown. Asked for only when a price is shown. */
const leagues = followLeague(
  () => (settings.value ? (settings.value.prices?.league ?? "") : undefined),
  () => refreshPrices(settings.value?.prices),
);
const league = leagues.league;
watch([market, () => settings.value?.prices?.league], ([shown]) => shown && leagues.check());
/** Help view ("?" in the title bar): each feature and how to use it. */
const helpOpen = ref(false);
const wealthOpen = ref(false);
const playedPending = ref(false);
const playedReturn = createPlayedReturn(
  (pending) => { playedPending.value = pending; },
  () => invoke("send_played", { windowAction: "return" }),
);
watch([wealthOpen, optionsOpen, helpOpen], () => playedReturn.cancel(), { flush: "sync" });
const notepadOpen = ref(false);
/** The note to open for editing (double-click on a screen note); `seq` refocuses the same note again. */
const noteToEdit = ref<{ id: number; seq: number }>();
function openNotepad(event?: { payload?: unknown }) {
  const id = event?.payload;
  // Opened without one: the last note double-clicked isn't opened again.
  noteToEdit.value = typeof id === "number" ? { id, seq: (noteToEdit.value?.seq ?? 0) + 1 } : undefined;
  openedFrom = null;
  optionsOpen.value = false;
  helpOpen.value = false;
  wealthOpen.value = false;
  notepadOpen.value = true;
}
watch([optionsOpen, helpOpen, wealthOpen], (views) => { if (views.some(Boolean)) notepadOpen.value = false; });
/** The title bar's pin. */
const pinned = ref(false);
watch([optionsOpen, helpOpen], ([options, help]) => { if (options || help) wealthOpen.value = false; });
watch(optionsOpen, (open) => open && (helpOpen.value = false));
watch(helpOpen, (open) => open && (optionsOpen.value = false));
/** Craft planner (fork feature), opened from the title bar or "Plan this craft". */
const plannerOpen = ref(false);
const plannerStart = ref<CraftTarget | null>(null);
/** The shown item can be planned: equipment with prefixes or suffixes the planner knows. */
const plannable = computed(() => (item.value && !market.value ? targetFromItem(item.value, modData) : undefined));
function planThisCraft() {
  plannerStart.value = plannable.value ? { ...plannable.value } : null;
  plannerOpen.value = true;
}
// The planner and the other views close each other.
watch(plannerOpen, (open) => {
  if (!open) return;
  optionsOpen.value = helpOpen.value = wealthOpen.value = notepadOpen.value = false;
});
watch([optionsOpen, helpOpen, wealthOpen, notepadOpen], (views) => { if (views.some(Boolean)) plannerOpen.value = false; });
watch(() => settings.value?.language, applyLanguage, { immediate: true });
watch(() => settings.value?.textColors, applyTextColors, { immediate: true, deep: true });
watch(() => settings.value?.overlay.strikeRemoved, applyStrikeRemoved, { immediate: true });
/** Donors don't see the donate bar. */
const supporter = ref(true);
/** "I have a code" in the donate bar: options open on the donor code form. */
const enterCode = ref(false);
const refreshSupporter = async () => (supporter.value = await invoke<boolean>("supporter_status"));
function openCodeForm() {
  enterCode.value = true;
  optionsOpen.value = true;
}

/** Options or help opened from the overlay's buttons: "Back" goes back to the overlay. */
interface OpenedFrom {
  fromOverlay: boolean;
  wasVisible: boolean;
}
let openedFrom: OpenedFrom | null = null;
watch([optionsOpen, helpOpen], ([options, help]) => {
  if (options || help || !openedFrom) return;
  const hideMain = !openedFrom.wasVisible;
  openedFrom = null;
  invoke("back_to_overlay", { hideMain }).catch(() => {});
});

const itemText = ref("");
/** The tiers wanted on a modifier, set on an item. */
const saveRules = (rules: ItemRules) => saveProfileRules(settings, rules);
/** "This is my gear": the item saved in the settings, by hand only. */
async function saveGear(slot: string, text: string | null) {
  settings.value = await saveSettings({ myGear: { [slot]: text || null } });
}

/**
 * Shows an item. A copy in game (fromGame) keeps the options or help open: the overlay shows the
 * item, and the main window (often pinned on the options) stays where it was, the item ready behind.
 */
function showItem(text: string, fromGame = false) {
  if (!fromGame) {
    openedFrom = null;
    optionsOpen.value = false;
  }
  itemText.value = text;
  item.value = readItem(text);
  error.value = item.value ? null : t("This text is not a Path of Exile 2 item.");
}

let unlisten: UnlistenFn | undefined;
let unlistenSettings: UnlistenFn | undefined;
let unlistenOptions: UnlistenFn | undefined;
let unlistenHelp: UnlistenFn | undefined;
let unlistenNotepad: UnlistenFn | undefined;
let unlistenSearch: UnlistenFn | undefined;
/** A search for the options, from a line of the overlay (a new object each time, so it runs again). */
const optionsSearch = ref<{ text: string } | null>(null);
function dismissMainView() {
  playedReturn.cancel();
  notepadOpen.value = false;
  // Clear the return route first: closing must never reopen an overlay.
  openedFrom = null;
  optionsOpen.value = false;
  helpOpen.value = false;
  enterCode.value = false;
  optionsSearch.value = null;
}
/** Windows' text size enlarges the page but not the window: the window follows it. */
const fitMainWindow = () => { invoke("fit_main_window", { pageScale: pageScale() }).catch(() => {}); };
const stopPageScale = onPageScale(fitMainWindow);
onMounted(async () => {
  watchDebugState();
  fitMainWindow();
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
    unlistenHelp = await listen<OpenedFrom | null>("open-help", ({ payload }) => {
      helpOpen.value = true;
      openedFrom = payload?.fromOverlay ? payload : null;
    });
    unlistenOptions = await listen<OpenedFrom | null>("open-options", ({ payload }) => {
      openedFrom = payload?.fromOverlay ? payload : null;
      optionsOpen.value = true;
      enterCode.value = false;
    });
    unlistenNotepad = await listen("open-notepad", openNotepad);
    unlistenSearch = await listen<string>("options-search", ({ payload }) => (optionsSearch.value = { text: payload }));
    unlisten = await listen<ItemCopyEvent>("item-copy", ({ payload }) => {
      if (payload.status === "copied") showItem(payload.text, true);
      else error.value = payload.error;
    });
  } catch {
    // Running in a plain browser (frontend development): no Tauri events.
  }
});
onUnmounted(() => {
  stopPageScale();
  leagues.stop();
  playedReturn.cancel();
  unlisten?.();
  unlistenSettings?.();
  unlistenOptions?.();
  unlistenHelp?.();
  unlistenSearch?.();
  unlistenNotepad?.();
});
</script>

<template>
  <div class="window">
  <TitleBar
    :played-pending="playedPending"
    @closing="dismissMainView"
    @abandon-played="playedReturn.cancel()"
    @pinned="(on) => (pinned = on)"
    :options-open="optionsOpen"
    :help-open="helpOpen"
    :back-open="wealthOpen || notepadOpen"
    :planner-open="plannerOpen"
    @toggle-planner="plannerOpen = !plannerOpen"
    @toggle-options="optionsOpen = !optionsOpen; enterCode = false"
    @toggle-help="helpOpen = !helpOpen"
    @back="wealthOpen = false; notepadOpen = false"
  />
  <main class="container">
    <!-- Wealth and Notepad are left through the title bar's back arrow, so their buttons only show elsewhere. -->
    <template v-if="!wealthOpen && !notepadOpen">
    <button class="wealth-access" @click="wealthOpen = true; optionsOpen = false; helpOpen = false"><AppIcon name="vault" /> {{ t("Wealth") }}</button>
    <button class="wealth-access" @click="openNotepad()"><AppIcon name="notebook-pen" /> {{ t("Notepad") }}</button>
    </template>
    <UpstreamNotice />
    <NotepadPanel v-if="notepadOpen && settings" :settings="settings" :focus-note="noteToEdit" @saved="settings = $event" />
    <WealthPanel v-else-if="wealthOpen" :settings="settings" :pinned="pinned" @played-sending="playedReturn.begin()" @played-finished="playedReturn.finish()" @chat-options="optionsSearch = { text: t('Send /played') }; optionsOpen = true" />
    <template v-else>
    <div v-if="debugState.recording" class="note-bad recording-banner">
      <span class="dot"></span> {{ t("Recording a problem") }}
      <button @click="optionsOpen = true">{{ t("Options") }}</button>
    </div>
    <div v-if="updateState.available" class="note-good update-banner">
      {{ t("LazyPoe2 {version} is available.", { version: updateState.available.version }) }}
      <button v-if="updateState.progress === null" class="primary" @click="installUpdate">{{ t("Install and restart") }}</button>
      <span v-else>{{ t("Downloading… {percent}%", { percent: updateState.progress }) }}</span>
    </div>
    <template v-if="optionsOpen">
      <h1 class="options-title">{{ t("Options") }}</h1>
      <OptionsPanel :start-unlock="enterCode" :start-search="optionsSearch" />
    </template>
    <HelpPage v-else-if="helpOpen" :settings="settings" @open-options="optionsOpen = true" />
    <CraftPlanner
      v-else-if="plannerOpen"
      :item="item"
      :start="plannerStart"
      :units="settings?.prices?.enabled ? settings.prices.units : []"
    />
    <template v-else>
    <HelpGuide v-if="!item" :settings="settings" @open-options="optionsOpen = true" @open-help="helpOpen = true" />
    <details v-else class="guide-folded">
      <summary>{{ t("What LazyPoe2 does") }}</summary>
      <HelpGuide :settings="settings" @open-options="optionsOpen = true" @open-help="helpOpen = true" />
    </details>

    <p v-if="error" class="error note-bad">{{ error }}</p>
    <button v-if="plannable" class="plan-craft" @click="planThisCraft">{{ t("Plan this craft") }}</button>
    <MarketView
      v-if="item && market"
      :item="item"
      :name="market"
      :units="settings?.prices?.units"
      :league="league"
      :sellers="false"
      :options="settings?.trade"
    />
    <ItemView v-else-if="item" :item="item" currency-bar :default-currencies="settings?.defaultCurrencies" :multi-currency="settings?.currencyMulti" :show-chances="settings?.showChances"
      :price-units="settings?.prices?.enabled ? settings.prices.units : []"
      :rules="profileRules(settings)"
      :score-levels="settings?.itemCheck?.showScore && !scoreSkipped(item, settings.itemCheck.scoreSkip) ? settings?.itemCheck?.levels : undefined"
      :my-gear="settings?.myGear"
      :item-text="itemText"
      :compare="settings?.itemCheck?.compare !== false"
      @rules="saveRules"
      @save-gear="saveGear"
      :weapon-sets="settings?.itemCheck?.weaponSets"
      :active-set="settings?.itemCheck?.activeSet" />

    <details class="pane debug">
      <summary>{{ t("Test without the game: paste item text") }}</summary>
      <textarea v-model="pasted" rows="10" :placeholder="t('Paste the text copied with Ctrl+C')"></textarea>
      <button @click="showItem(pasted)">{{ t("Parse") }}</button>
    </details>
    <p class="hint data">{{ t("Mod data: RePoE PoE2 {version} ({date})", { version: modDataVersion.version, date: modDataVersion.date }) }}</p>
    </template>
    </template>
  </main>
  <DonateBar v-if="!supporter" @enter-code="openCodeForm" />
  <!-- Outside the scrolling content and the donate bar: always visible, for supporters too. -->
  <GggNotice class="window-notice" />
  <WhatsNew />
  <SpanishNote />
  <CrashDialog />
  </div>
</template>

<style scoped>
/* The title bar stays put; only the content scrolls. */
.window { display: flex; flex-direction: column; gap: 4px; height: 100vh; box-sizing: border-box; padding: 6px; background: var(--lead-solid); }
.container { flex: 1; min-height: 0; overflow-y: auto; padding: 1em 1.1em; background: var(--page); border-radius: 5px; }
.wealth-access { margin: 0 0.4em 0.8em 0; padding: 0.4em 0.9em; }
.window-notice { flex: none; padding: 0.35em 1em 0.4em; background: var(--page); border-radius: 5px 5px 11px 11px; text-align: center; }
.recording-banner, .update-banner { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4em 0.6em; margin-bottom: 0.6em; }
.recording-banner button { margin-left: auto; }
.recording-banner .dot { width: 0.7em; height: 0.7em; border-radius: 50%; background: var(--rec); box-shadow: 0 0 0 1.5px var(--text); }
.guide-folded { margin-bottom: 0.6em; }
.guide-folded summary { margin-bottom: 0.4em; font-weight: 600; }
.data { margin: 1em 0 0; color: var(--muted); font-size: calc(var(--u) * 0.88); }
.options-title { margin: 0 0 0.3em; }
.debug { margin-top: 1em; background: var(--pane-solid); }
.debug textarea { width: 100%; margin: 0.5em 0; }
.plan-craft { margin-bottom: 0.6em; }
</style>
