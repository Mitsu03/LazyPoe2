<script setup lang="ts">
// Currency prices (poe.ninja): on/off, the league they come from and the currencies they're shown in.
import { computed, onMounted, onUnmounted, ref } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getSettings, saveSettings, type Settings } from "../settings";
import { currentLeague, loadLeagues, prices, PRICE_UNITS, refreshPrices, type PriceUnit } from "../prices";
import { gameName, t } from "../i18n";

const settings = ref<Settings | null>(null);
const leagueError = ref("");
const refreshing = ref(false);

/** Fetches the prices now, without waiting for the hourly refresh. */
async function refreshNow() {
  if (!settings.value || refreshing.value) return;
  refreshing.value = true;
  try {
    await refreshPrices(settings.value.prices, true);
  } finally {
    refreshing.value = false;
  }
}

async function update(change: Partial<Settings["prices"]>) {
  if (!settings.value) return;
  const next: Settings = { ...settings.value, prices: { ...settings.value.prices, ...change } };
  settings.value = next;
  await saveSettings(next);
  refreshPrices(next.prices);
}
function toggleUnit(id: PriceUnit) {
  const units = settings.value!.prices.units;
  update({ units: units.includes(id) ? units.filter((u) => u !== id) : [...units, id] });
}

const updated = computed(() => {
  const s = prices.snapshot;
  return s ? new Date(s.fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
});

let unlisten: UnlistenFn | undefined;
onMounted(async () => {
  settings.value = await getSettings();
  unlisten = await listen<Settings>("settings-changed", ({ payload }) => (settings.value = payload));
  loadLeagues().catch((e) => (leagueError.value = String(e)));
  refreshPrices(settings.value.prices);
});
onUnmounted(() => unlisten?.());
</script>

<template>
  <section v-if="settings" class="prices">
    <h2>{{ t("Prices") }}</h2>
    <label class="check">
      <input type="checkbox" :checked="settings.prices.enabled" @change="update({ enabled: !settings.prices.enabled })" />
      {{ t("Show the price of ticked currencies (poe.ninja)") }}
    </label>
    <template v-if="settings.prices.enabled">
      <label class="row">
        <span class="name">{{ t("League") }}</span>
        <select :value="settings.prices.league" @change="update({ league: ($event.target as HTMLSelectElement).value })">
          <option value="">
            {{ prices.leagues.length ? t("Current league: {league}", { league: currentLeague(prices.leagues) }) : t("Current league (softcore)") }}
          </option>
          <option v-for="l in prices.leagues" :key="l.name" :value="l.name">{{ l.displayName }}</option>
          <option
            v-if="settings.prices.league && !prices.leagues.some((l) => l.name === settings!.prices.league)"
            :value="settings.prices.league"
          >
            {{ settings.prices.league }}
          </option>
        </select>
      </label>
      <p v-if="!settings.prices.league" class="help">{{ t("Follows the new league by itself when it starts.") }}</p>
      <div class="row">
        <span class="name">{{ t("Shown in") }}</span>
        <label v-for="u in PRICE_UNITS" :key="u.id" class="check unit">
          <input type="checkbox" :checked="settings.prices.units.includes(u.id)" @change="toggleUnit(u.id)" />
          {{ t(gameName(u.name)) }}
        </label>
      </div>
      <button class="refresh" :disabled="refreshing" @click="refreshNow">
        {{ refreshing ? t("Refreshing…") : t("Refresh prices now") }}
      </button>
      <p class="help">
        <template v-if="prices.error">{{ t("Couldn't get the prices:") }} {{ prices.error }}</template>
        <template v-else-if="prices.snapshot">{{ t("Prices of {league}, updated at {time}. Refreshed every hour.", { league: prices.snapshot.league, time: updated }) }}</template>
        <template v-if="leagueError"> · {{ leagueError }}</template>
      </p>
    </template>
  </section>
</template>

<style scoped>
.prices { margin-top: 1.2rem; }
h2 { font-size: 1.1rem; color: #d8b36a; margin: 0 0 0.4rem; }
.name { color: #e8e2d0; min-width: 6rem; }
.row { display: flex; align-items: center; gap: 0.8rem; margin: 0.4rem 0; flex-wrap: wrap; }
.check { display: flex; align-items: center; gap: 0.5rem; cursor: pointer; color: #c9c2ad; }
.unit { gap: 0.3rem; }
.refresh { margin: 0.3rem 0 0; }
select { background: #1e1a15; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 4px; padding: 0.2rem 0.4rem; }
.help { color: #8a8170; font-size: 0.85em; margin: 0.2rem 0 0.6rem; }
</style>
