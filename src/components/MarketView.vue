<script setup lang="ts">
// Currency, essences, fragments, soul cores, runes…: their poe.ninja price, for one and for the
// stack, and a link to the trade site's exchange (where they are bought and sold).
import { computed, nextTick, onMounted, watch } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { ParsedItem } from "../item/parser";
import { exchangeUrl } from "../item/market";
import { modData } from "../mod-data";
import { priceLabel, prices } from "../prices";
import { t } from "../i18n";

const props = defineProps<{ item: ParsedItem; name: string; units?: string[]; league: string }>();
const emit = defineEmits<{ layout: [] }>();

/** Every unit, so the price reads in Exalted and Divine even if the options show one. */
const units = computed(() => (props.units?.length ? props.units : ["exalted", "divine"]));
const one = computed(() => priceLabel(props.name, units.value));
const stack = computed(() => (props.item.stackSize && props.item.stackSize > 1 ? priceLabel(props.name, units.value, props.item.stackSize) : ""));
const exchange = computed(() => exchangeUrl(props.name, modData, props.league));

onMounted(() => nextTick(() => emit("layout")));
watch([one, stack], () => nextTick(() => emit("layout")));
</script>

<template>
  <section class="market">
    <h2>{{ item.name ?? item.baseType }}</h2>
    <p class="meta">{{ item.itemClassLabel ?? item.itemClass }}<span v-if="item.stackSize"> · {{ t("Stack of {n}", { n: item.stackSize }) }}</span></p>
    <template v-if="one">
      <p class="price">
        <span class="label">{{ t("Price") }}</span> <b>{{ one }}</b>
      </p>
      <p v-if="stack" class="price">
        <span class="label">{{ t("The stack ({n})", { n: item.stackSize ?? 0 }) }}</span> <b>{{ stack }}</b>
      </p>
      <p class="source">{{ t("Price on poe.ninja ({league})", { league: prices.snapshot?.league ?? league }) }}</p>
    </template>
    <p v-else class="source">{{ prices.error ? prices.error : t("No poe.ninja price for this item yet.") }}</p>
    <div class="actions">
      <button v-if="exchange" @click="openUrl(exchange)">{{ t("Exchange on the trade site") }} ↗</button>
    </div>
  </section>
</template>

<style scoped>
.market { padding: 0.2rem 0 0.4rem; }
h2 { margin: 0; color: #e8e2d0; font-size: 1.1em; }
.meta { margin: 0.15rem 0 0.5rem; color: #a59d8a; }
.price { margin: 0.2rem 0; }
.price .label { color: #a59d8a; display: inline-block; min-width: 6.5rem; }
.price b { color: #2fd6a6; font-size: 1.1em; }
.source { margin: 0.4rem 0; color: #7d7564; font-size: 0.85em; }
.actions { margin-top: 0.5rem; }
.actions button {
  background: #1e1a15; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 4px;
  padding: 0.3rem 0.7rem; font: inherit; cursor: pointer;
}
.actions button:hover { border-color: #2fd6a6; }
</style>
