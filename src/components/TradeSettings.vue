<script setup lang="ts">
// Price check: how "Search on the trade site" (Alt + F, the magnifier in the overlay) builds its search.
import { onMounted, onUnmounted, ref } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getSettings, saveSettings, type Settings } from "../settings";
import { DEFAULT_TRADE_OPTIONS, SALE_TYPES } from "../item/trade";
import type { SaleType } from "../settings";
import { t } from "../i18n";
import TradeLoginSettings from "./TradeLoginSettings.vue";

const settings = ref<Settings | null>(null);
/** The "close to it" share, kept while "exact" is picked so switching back restores it. */
const closePercent = ref(90);

const trade = () => ({ ...DEFAULT_TRADE_OPTIONS, ...settings.value?.trade });

async function update(change: Partial<Settings["trade"]>) {
  if (!settings.value) return;
  const next: Settings = { ...settings.value, trade: { ...trade(), ...change } };
  settings.value = next;
  await saveSettings(next);
}

function setClose(event: Event) {
  closePercent.value = Number((event.target as HTMLInputElement).value);
  update({ minPercent: closePercent.value });
}

let unlisten: UnlistenFn | undefined;
onMounted(async () => {
  settings.value = await getSettings();
  if (trade().minPercent < 100) closePercent.value = trade().minPercent;
  unlisten = await listen<Settings>("settings-changed", ({ payload }) => (settings.value = payload));
});
onUnmounted(() => unlisten?.());
</script>

<template>
  <section v-if="settings" class="trade-settings">
    <h2>{{ t("Price check") }}</h2>
    <p class="help">
      {{ t("Price check: press Alt + F on an item in game (or click the magnifier at the top of the overlay) and tick, in the overlay, what to search; then open it on the trade site. Alt + T opens the search straight in your browser. Both search in the league chosen at the top of the options.") }}
    </p>

    <p class="name">{{ t("Items searched") }}</p>
    <label class="check">
      <input type="radio" name="trade-base" :checked="!trade().sameBase" @change="update({ sameBase: false })" />
      {{ t("Any item of the same kind (any body armour, any ring…): more results, a better idea of the price") }}
    </label>
    <label class="check">
      <input type="radio" name="trade-base" :checked="trade().sameBase" @change="update({ sameBase: true })" />
      {{ t("Only the same base (Adorned Coat…)") }}
    </label>

    <p class="name next">{{ t("Modifier values searched") }}</p>
    <label class="check">
      <input type="radio" name="trade-values" :checked="trade().minPercent >= 100" @change="update({ minPercent: 100 })" />
      {{ t("At least the item's exact value") }}
    </label>
    <label class="check">
      <input type="radio" name="trade-values" :checked="trade().minPercent < 100" @change="update({ minPercent: closePercent })" />
      {{ t("Close to it: from a share of the item's value") }}
    </label>
    <label v-if="trade().minPercent < 100" class="slider">
      <span class="name">{{ t("From") }}</span>
      <input type="range" min="50" max="99" step="1" :value="trade().minPercent" @change="setClose" @input="closePercent = Number(($event.target as HTMLInputElement).value)" />
      <span class="value">{{ t("{percent}% of it", { percent: closePercent }) }}</span>
    </label>
    <p class="help">{{ t("For example, +100 to maximum Life is searched from {value}. Small values (under 10) are always searched as they are.", { value: trade().minPercent >= 100 ? 100 : closePercent }) }}</p>

    <label class="row next">
      <span class="name">{{ t("Listings") }}</span>
      <select :value="trade().saleType" @change="update({ saleType: ($event.target as HTMLSelectElement).value as SaleType })">
        <option v-for="s in SALE_TYPES" :key="s.id" :value="s.id">{{ t(s.label) }}</option>
      </select>
    </label>
    <p class="help">{{ t("As on the trade site. Instant Buyout: items you can buy right away, without whispering the seller.") }}</p>

    <label class="row next">
      <span class="name">{{ t("Prices shown in the overlay") }}</span>
      <select :value="trade().listings" @change="update({ listings: Number(($event.target as HTMLSelectElement).value) })">
        <option :value="10">{{ t("The 10 cheapest (recommended)") }}</option>
        <option :value="20">{{ t("The 20 cheapest") }}</option>
      </select>
    </label>
    <p class="help">{{ t("Each price check is one search on the trade site, plus one request per 10 prices. The site limits how many it accepts: LazyPoe2 keeps within its limits and says when to wait. For more, open the search on the trade site.") }}</p>

    <p class="name next">{{ t("Life, mana, resistances and attributes are searched") }}</p>
    <label class="check">
      <input type="radio" name="trade-totals" :checked="(trade().totals ?? 'total') === 'total'" @change="update({ totals: 'total' })" />
      {{ t("By total: the trade site adds up every source (any item with as much, however it gets it)") }}
    </label>
    <label class="check">
      <input type="radio" name="trade-totals" :checked="trade().totals === 'mods'" @change="update({ totals: 'mods' })" />
      {{ t("By modifier: the same modifiers as the item") }}
    </label>
    <label class="check">
      <input type="radio" name="trade-totals" :checked="trade().totals === 'both'" @change="update({ totals: 'both' })" />
      {{ t("Both: the total and the modifiers (fewest results)") }}
    </label>

    <p class="name next">{{ t("Modifiers ticked at first (price check, Alt + F)") }}</p>
    <label class="row">
      <span class="name">{{ t("Tier") }}</span>
      <select :value="trade().tickTier" @change="update({ tickTier: Number(($event.target as HTMLSelectElement).value) })">
        <option v-for="n in 5" :key="n" :value="n">{{ n === 1 ? "T1" : `T1 – T${n}` }}</option>
      </select>
    </label>
    <label class="row">
      <span class="name">{{ t("Otherwise") }}</span>
      <select :value="trade().bestTiers" @change="update({ bestTiers: Number(($event.target as HTMLSelectElement).value) })">
        <option v-for="n in 4" :key="n" :value="n">{{ t(n === 1 ? "the item's best tier" : "the item's {n} best tiers", { n }) }}</option>
      </select>
    </label>
    <p class="help">{{ t("When the item has no modifier of these tiers. For example with 2 best tiers, an item with T4, T3 and T9 modifiers gets its T3 and T4 ones ticked.") }}</p>

    <TradeLoginSettings />
  </section>
</template>

<style scoped>
.trade-settings { margin-top: 1.2rem; }
h2 { font-size: 1.1rem; color: #d8b36a; margin: 0 0 0.4rem; }
.name { color: #e8e2d0; margin: 0.3rem 0; }
.next { margin-top: 0.8rem; }
.check { display: flex; align-items: center; gap: 0.5rem; cursor: pointer; color: #c9c2ad; margin: 0.25rem 0; }
.slider { display: grid; grid-template-columns: 4rem 1fr 6rem; align-items: center; gap: 0.6rem; max-width: 32rem; margin: 0.3rem 0 0 1.6rem; }
.slider input { accent-color: #2fd6a6; }
.value { color: #c9c2ad; text-align: right; }
.row { display: flex; align-items: center; gap: 0.8rem; }
select { background: #1e1a15; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 4px; padding: 0.2rem 0.4rem; }
.help { color: #8a8170; font-size: 0.85em; margin: 0.2rem 0 0.6rem; }
</style>
