<script setup lang="ts">
import { gameName, t } from "../i18n";
import { onMounted, onUnmounted, ref } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getSettings, saveSettings, type Settings } from "../settings";
import { BASIC_CURRENCIES, AVAILABLE_CURRENCIES, type CurrencyId } from "../item/currency";

const settings = ref<Settings | null>(null);

async function save(defaultCurrencies: CurrencyId[]) {
  if (!settings.value) return;
  const next: Settings = { ...settings.value, defaultCurrencies };
  await saveSettings(next);
  settings.value = next;
}

async function setMulti(currencyMulti: boolean) {
  if (!settings.value) return;
  const next: Settings = { ...settings.value, currencyMulti };
  await saveSettings(next);
  settings.value = next;
}

function toggle(id: CurrencyId) {
  const list = settings.value?.defaultCurrencies ?? [];
  save(list.includes(id) ? list.filter((c) => c !== id) : [...list, id]);
}

let unlisten: UnlistenFn | undefined;
onMounted(async () => {
  settings.value = await getSettings();
  unlisten = await listen<Settings>("settings-changed", ({ payload }) => (settings.value = payload));
});
onUnmounted(() => unlisten?.());
</script>

<template>
  <section v-if="settings" class="currencies">
    <h2>{{ t("Currency bar") }}</h2>
    <div class="mode">
      <label><input type="radio" :checked="!settings.currencyMulti" @change="setMulti(false)" /> {{ t("One currency at a time: clicking one unticks the other") }}</label>
      <label><input type="radio" :checked="settings.currencyMulti" @change="setMulti(true)" /> {{ t("Several at once: their lists are combined") }}</label>
    </div>
    <h2 class="next">{{ t("Default currencies") }}</h2>
    <p class="help">{{ t("Ticked in the overlay's currency bar when an item is shown, if they can be used on it.") }}</p>
    <div class="list">
      <button
        v-for="c in AVAILABLE_CURRENCIES"
        :key="c.id"
        class="currency"
        :class="{ active: settings.defaultCurrencies.includes(c.id) }"
        :title="`${gameName(c.name)}\n${t(c.effect)}`"
        @click="toggle(c.id)"
      >
        <img :src="c.icon" :alt="gameName(c.name)" />
        <span>{{ t(gameName(c.name)) }}</span>
      </button>
    </div>
    <button class="reset" @click="save([...BASIC_CURRENCIES])">{{ t("Reset to basic currencies") }}</button>
  </section>
</template>

<style scoped>
.currencies { margin-top: 1.2rem; }
h2 { font-size: 1.1rem; color: #d8b36a; margin: 0 0 0.2rem; }
.help { color: #8a8170; font-size: 0.85em; margin: 0 0 0.5rem; }
.mode { display: flex; flex-direction: column; gap: 0.2rem; margin: 0 0 0.9rem; color: #e8e2d0; }
.mode label { display: flex; align-items: center; gap: 0.4rem; cursor: pointer; }
h2.next { margin-top: 0.4rem; }
.list { display: grid; grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr)); gap: 0.3rem; }
.currency {
  display: flex; align-items: center; gap: 0.5rem; padding: 0.2rem 0.5rem; cursor: pointer; text-align: left;
  background: #1e1a15; color: #8a8170; border: 1px solid #3a342a; border-radius: 4px; opacity: 0.6;
}
.currency img { width: 1.8rem; height: 1.8rem; object-fit: contain; }
.currency.active { color: #e8e2d0; border-color: #2fd6a6; background: #10302a; opacity: 1; }
.currency:hover { border-color: #8a7c60; }
.reset { margin-top: 0.5rem; background: #3a342a; color: #e8e2d0; border: 1px solid #6b604c; padding: 0.25rem 0.8rem; cursor: pointer; }
.reset:hover { border-color: #8a7c60; }
</style>
