<script setup lang="ts">
// poe.ninja's price of one item, by name: one, the stack, the last 7 days and the volume, or that it
// has none. Shown for currency and other stackables, and for the gems poe.ninja follows. Nothing is
// sent for it: these are the prices the app already has.
import { computed, nextTick, watch } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import AppIcon from "./AppIcon.vue";
import { CATEGORY_NAMES, ninjaUrl, priceLabel, prices, pricesOf, valueLabel } from "../prices";
import { LEAGUE_UNKNOWN } from "../league";
import { t } from "../i18n";

const props = defineProps<{ name: string; units?: string[]; league: string; stack?: number }>();
const emit = defineEmits<{ layout: [] }>();

/** This item's page on poe.ninja, in the prices' league. */
const ninjaPage = computed(() => ninjaUrl(props.name));
const units = computed(() => (props.units?.length ? props.units : ["exalted", "divine"]));
/** The prices kept can be another league's (prices off, or the league just changed): then none. */
const snapshot = computed(() => pricesOf(props.league));
const one = computed(() => (snapshot.value ? priceLabel(props.name, units.value) : ""));
/** The categories that didn't arrive: the item may be in one of them. */
const missing = computed(() => (snapshot.value ? (snapshot.value.missing ?? []) : prices.failed).map((c) => t(CATEGORY_NAMES[c] ?? c)).join(", "));
const total = computed(() => (props.stack && props.stack > 1 ? priceLabel(props.name, units.value, props.stack) : ""));
const trend = computed(() => snapshot.value?.trends?.[props.name]);
/** The line: one point a day, from the first day with data. */
const sparkline = computed(() => {
  const days = trend.value?.days ?? [];
  const points = days.map((v, i) => ({ i, v })).filter((p): p is { i: number; v: number } => p.v !== null);
  if (points.length < 2) return "";
  const lo = Math.min(...points.map((p) => p.v));
  const hi = Math.max(...points.map((p) => p.v));
  const span = hi - lo || 1;
  const x = (i: number) => (i / Math.max(days.length - 1, 1)) * 60;
  const y = (v: number) => 18 - ((v - lo) / span) * 16;
  return points.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ");
});
const change = computed(() => {
  const c = trend.value?.change;
  return c === undefined ? "" : `${c > 0 ? "+" : ""}${Math.round(c)}%`;
});
const volume = computed(() => (trend.value?.volume ? valueLabel(trend.value.volume, units.value) : ""));
watch([one, total, sparkline], () => nextTick(() => emit("layout")));
</script>

<template>
  <div v-if="one" class="pane quote">
    <p class="price">
      <span class="label">{{ t("Price") }}</span> <b>{{ one }}</b>
    </p>
    <p v-if="total" class="price">
      <span class="label">{{ t("The stack ({n})", { n: stack ?? 0 }) }}</span> <b>{{ total }}</b>
    </p>
    <p v-if="trend" class="price trend">
      <span class="label">{{ t("Last 7 days") }}</span>
      <svg v-if="sparkline" viewBox="0 0 60 20" width="60" height="20" aria-hidden="true">
        <path :d="sparkline" fill="none" :stroke="trend.change < 0 ? 'var(--bad)' : 'var(--good)'" stroke-width="1.6" stroke-linejoin="round" />
      </svg>
      <b :class="{ down: trend.change < 0 }">{{ change }}</b>
    </p>
    <p v-if="volume" class="price">
      <span class="label">{{ t("Volume an hour") }}</span> <span class="volume">{{ volume }}</span>
    </p>
    <p class="source">
      <a v-if="ninjaPage" :href="ninjaPage" :title="t('Open this item on poe.ninja')" @click.prevent="openUrl(ninjaPage)"
        >{{ t("Price on poe.ninja ({league})", { league }) }} <AppIcon name="external-link" /></a
      >
      <template v-else>{{ t("Price on poe.ninja ({league})", { league }) }}</template>
    </p>
  </div>
  <p v-else class="pane source">
    {{ prices.error && !prices.failed.length ? prices.error : t(league ? "No poe.ninja price for this item yet." : LEAGUE_UNKNOWN) }}
    <template v-if="missing">{{ t("Missing for now: {list}. Items of these categories show no price. LazyPoe2 asks for them again later.", { list: missing }) }}</template>
  </p>
</template>

<style scoped>
p { margin: 0; }
.quote { padding-block: 0.5em; }
.price { display: flex; align-items: center; gap: 0.5em; padding: 0.12em 0; }
.price .label { color: var(--text2); min-width: 8em; }
.price b { color: var(--accent); font-size: calc(var(--u) * 1.15); font-weight: 800; }
.price.trend b { color: var(--good); }
.price.trend b.down { color: var(--bad); }
.source { color: var(--muted); font-size: calc(var(--u) * 0.88); }
.quote .source { margin-top: 0.25em; }
.source a { color: var(--link); text-underline-offset: 2px; cursor: pointer; }
</style>
