<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
// Currency, essences, fragments, soul cores, runes…: items traded by name.
// Alt + V: poe.ninja's price (one, the stack), its last 7 days and its volume,
// and the currency that pays the most or costs the least.
// Alt + F (sellers): also the trade site's exchange offers, cheapest first, as the price check.
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { ParsedItem } from "../item/parser";
import { exchangeOffers, exchangeQuery, exchangeRates, exchangeUrl, sortOffers, type Offer } from "../item/market";
import ExchangeOffers from "./ExchangeOffers.vue";
import PairRates from "./PairRates.vue";
import { errorText } from "../item/listing";
import TradeError from "./TradeError.vue";
import { isOwnAccount } from "../item/trade-listing";
import { LEAGUE_UNKNOWN } from "../league";
import { CATEGORY_NAMES, ninjaUrl, priceLabel, prices, valueLabel } from "../prices";
import { modData } from "../mod-data";
import type { TradeOptions } from "../item/trade";
import { t } from "../i18n";

const props = defineProps<{
  item: ParsedItem;
  name: string;
  units?: string[];
  league: string;
  /** Show the exchange's sellers (Alt + F, or the magnifier). */
  sellers: boolean;
  options?: Partial<TradeOptions>;
}>();
const emit = defineEmits<{ layout: [];
  /** Advanced Trading, on its bulk exchange. */
  advanced: [] }>();
const layout = () => nextTick(() => emit("layout"));

/** This item's page on poe.ninja, in the prices' league. */
const ninjaPage = computed(() => ninjaUrl(props.name));
const units = computed(() => (props.units?.length ? props.units : ["exalted", "divine"]));
const one = computed(() => priceLabel(props.name, units.value));
/** The categories that didn't arrive: the item may be in one of them. */
const missing = computed(() => (prices.snapshot ? (prices.snapshot.missing ?? []) : prices.failed).map((c) => t(CATEGORY_NAMES[c] ?? c)).join(", "));
const stack = computed(() => (props.item.stackSize && props.item.stackSize > 1 ? priceLabel(props.name, units.value, props.item.stackSize) : ""));
const exchange = computed(() => props.league && exchangeUrl(props.name, modData, props.league, props.options?.saleType));

// --- Last 7 days (poe.ninja) -------------------------------------------------------------------
const trend = computed(() => prices.snapshot?.trends?.[props.name]);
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

// --- Sellers (the trade site's exchange) -------------------------------------------------------
/** As answered: sorted below, again when prices arrive after them. */
const received = ref<{ list: Offer[]; league: string } | null>(null);
const offers = computed(() => received.value && sortOffers(received.value.list, exchangeRates(prices.snapshot, received.value.league, modData)).slice(0, props.options?.listings === 20 ? 20 : 10));
const total = ref(0);
const loading = ref(false);
const error = ref("");
let sellerGeneration = 0;
onUnmounted(() => { sellerGeneration++; });
async function loadSellers() {
  const mine = ++sellerGeneration;
  const id = modData.exchange?.[props.name];
  if (!id) return;
  // Searched once the league is known (watched below).
  if (!props.league) {
    error.value = t(LEAGUE_UNKNOWN);
    return layout();
  }
  loading.value = true;
  error.value = "";
  const league = props.league;
  try {
    const answer = await invoke<{ total?: number; result?: Record<string, unknown> }>("trade_exchange", {
      league,
      query: exchangeQuery(id, props.options?.saleType),
    });
    if (mine !== sellerGeneration) return;
    total.value = answer.total ?? 0;
    received.value = { list: exchangeOffers(answer).filter((o) => !isOwnAccount(o.account, props.options?.account)), league };
  } catch (e) {
    if (mine !== sellerGeneration) return;
    error.value = errorText(e);
  } finally {
    if (mine !== sellerGeneration) return;
    loading.value = false;
    layout();
  }
}

// Sellers asked for: searched once per item (one request).
watch(
  () => [props.sellers, props.name, props.league, props.item, props.options?.saleType] as const,
  ([sellers]) => {
    sellerGeneration++;
    loading.value = false;
    received.value = null;
    total.value = 0;
    error.value = "";
    if (sellers) loadSellers();
    layout();
  },
  { immediate: true },
);
onMounted(layout);
watch([one, stack, sparkline], layout);
</script>

<template>
  <section class="market">
    <header class="item-head">
      <h2>{{ item.name ?? item.baseLabel ?? item.baseType }}</h2>
      <p class="meta">
        {{ item.itemClassLabel ?? item.itemClass }}<span v-if="item.stackSize"> · {{ t("Stack of {n}", { n: item.stackSize }) }}</span>
      </p>
    </header>

    <div v-if="one" class="pane quote">
      <p class="price">
        <span class="label">{{ t("Price") }}</span> <b>{{ one }}</b>
      </p>
      <p v-if="stack" class="price">
        <span class="label">{{ t("The stack ({n})", { n: item.stackSize ?? 0 }) }}</span> <b>{{ stack }}</b>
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
          >{{ t("Price on poe.ninja ({league})", { league: prices.snapshot?.league ?? league }) }} <AppIcon name="external-link" /></a
        >
        <template v-else>{{ t("Price on poe.ninja ({league})", { league: prices.snapshot?.league ?? league }) }}</template>
      </p>
    </div>
    <p v-else class="pane source">
      {{ prices.error && !prices.failed.length ? prices.error : t("No poe.ninja price for this item yet.") }}
      <template v-if="missing">{{ t("Missing for now: {list}. Items of these categories show no price. LazyPoe2 asks for them again later.", { list: missing }) }}</template>
    </p>

    <PairRates v-if="one" :name="name" :stack="item.stackSize" @layout="layout" />

    <section v-if="sellers" class="prices">
      <TradeError v-if="error" :key="error" :error="error" />
      <p v-if="loading" class="total">{{ t("Searching…") }}</p>
      <template v-else-if="offers">
        <p class="total">{{ t("{n} sellers on the exchange", { n: total.toLocaleString() }) }}</p>
        <ExchangeOffers v-if="offers.length" :offers="offers" @layout="layout" @error="(text) => (error = text)" />
      </template>
    </section>

    <div class="actions">
      <button v-if="sellers && offers && !loading" @click="loadSellers">{{ t("Search again") }}</button>
      <button :title="t('Every option of the bulk exchange')" @click="emit('advanced')">{{ t("Advanced Trading") }}</button>
      <button v-if="exchange" @click="openUrl(exchange)">{{ t("Exchange on the trade site") }} <AppIcon name="external-link" /></button>
    </div>
  </section>
</template>

<style scoped>
.market { display: flex; flex-direction: column; gap: 0.25em; }
.item-head { margin: 0; }
h2 { font-size: calc(var(--u) * 1.3); }
p { margin: 0; }
.meta { color: var(--text); font-size: calc(var(--u) * 0.87); }
.quote { padding-block: 0.5em; }
.price { display: flex; align-items: center; gap: 0.5em; padding: 0.12em 0; }
.price .label { color: var(--text2); min-width: 8em; }
.price b { color: var(--accent); font-size: calc(var(--u) * 1.15); font-weight: 800; }
.price.trend b { color: var(--good); }
.price.trend b.down { color: var(--bad); }
.source { color: var(--muted); font-size: calc(var(--u) * 0.88); }
.quote .source { margin-top: 0.25em; }
.source a { color: var(--link); text-underline-offset: 2px; cursor: pointer; }
.actions { display: flex; flex-wrap: wrap; gap: 0.25em; }
.actions button { padding: 0.5em 0.9em; }
.prices { display: flex; flex-direction: column; gap: 0.2em; }
.prices .total { padding: 0.2em 0.9em 0; font-weight: 700; font-size: calc(var(--u) * 0.97); }
</style>
