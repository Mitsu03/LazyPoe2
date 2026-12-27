<script setup lang="ts">
// Which currency to sell or buy an item with: poe.ninja's real rates, pair by pair.
// Nothing while they load, nor when poe.ninja doesn't answer: the price above stays as it is.
import { nextTick, ref, watch } from "vue";
import { pairRates, type PairRates, type Verdict } from "../ninja-pairs";
import { prices } from "../prices";
import { t } from "../i18n";

const props = defineProps<{ name: string }>();
const emit = defineEmits<{ layout: [] }>();

const found = ref<PairRates | null>(null);
let generation = 0;
watch(
  () => [props.name, prices.snapshot?.league, prices.snapshot?.pages?.[props.name]] as const,
  async () => {
    const mine = ++generation;
    found.value = null;
    const answer = await pairRates(props.name);
    if (mine !== generation) return;
    found.value = answer;
    if (answer) nextTick(() => emit("layout"));
  },
  { immediate: true },
);

/** Two currencies can be the best: they are the same within 2%, no difference is written. */
const verdict = (v: Verdict, gap: number, sign: string) =>
  [v === "best" ? t("Best") : v === "worst" ? t("Worst") : "", gap && v !== "best" ? `${sign}${gap}%` : ""].filter(Boolean).join(" ") || "–";
</script>

<template>
  <section v-if="found" class="pane pairs">
    <h3>{{ t("Sell or buy with which currency?") }}</h3>
    <table>
      <thead>
        <tr>
          <th scope="col">{{ t("Currency") }}</th>
          <th scope="col">{{ t("Price of one") }}</th>
          <th scope="col">{{ t("Same as") }}</th>
          <template v-if="found.state === 'compared'">
            <th scope="col">{{ t("To sell") }}</th>
            <th scope="col">{{ t("To buy") }}</th>
          </template>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in found.rows" :key="r.unit" :class="{ thin: r.thin }">
          <th scope="row">{{ t(r.name) }}</th>
          <td>{{ r.rate }}</td>
          <td>{{ r.common }}</td>
          <td v-if="found.state === 'compared' && r.thin" colspan="2">{{ t("Too few trades") }}</td>
          <template v-else-if="found.state === 'compared'">
            <td><span :class="['verdict', r.sell]">{{ verdict(r.sell, r.sellGap, "−") }}</span></td>
            <td><span :class="['verdict', r.buy]">{{ verdict(r.buy, r.buyGap, "+") }}</span></td>
          </template>
        </tr>
      </tbody>
    </table>
    <p v-if="found.state === 'same'">{{ t("Practically the same price with each currency.") }}</p>
    <p v-else-if="found.state === 'few'">{{ t("Too few trades to say which currency is best.") }}</p>
    <p v-else>{{ t("To sell, best is the currency that pays you the most; to buy, the one that costs you the least.") }}</p>
    <p class="source">{{ t("Rates from poe.ninja. The game's exchange can differ.") }}</p>
  </section>
</template>

<style scoped>
.pairs { padding-block: 0.5em; font-size: calc(var(--u) * 0.92); }
h3 { margin: 0 0 0.25em; font-size: calc(var(--u) * 1); }
p { margin: 0.25em 0 0; color: var(--text2); font-size: calc(var(--u) * 0.88); }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 0.2em 0.5em 0.2em 0; text-align: left; font-weight: 400; }
thead th { color: var(--text2); font-size: calc(var(--u) * 0.85); vertical-align: bottom; }
tbody th { font-weight: 700; }
td { font-variant-numeric: tabular-nums; }
td:not([colspan]) { white-space: nowrap; }
.thin, .source { color: var(--muted); }
.verdict { display: inline-block; white-space: nowrap; }
.verdict.best, .verdict.worst { padding: 0.05em 0.5em; border-radius: 6px; font-weight: 700; }
.verdict.best { background: var(--good-pane); color: var(--good); box-shadow: inset 0 0 0 1px var(--good-line); }
.verdict.worst { background: var(--bad-pane); color: var(--bad-text); box-shadow: inset 0 0 0 1px var(--bad-line); }
</style>
