<script setup lang="ts">
// Which currency to sell or buy an item with: poe.ninja's real rates, pair by pair,
// and the whole numbers they are really traded in: best and worst go by these.
// Nothing while they load, nor when poe.ninja doesn't answer: the price above stays as it is.
import { computed, nextTick, ref, watch } from "vue";
import { comparePairs, pairDetails, type PairDetails, type PairRate, type Verdict } from "../ninja-pairs";
import { prices } from "../prices";
import { t } from "../i18n";

const props = defineProps<{ name: string; /** How many were copied. */ stack?: number }>();
const emit = defineEmits<{ layout: [] }>();

const details = ref<PairDetails | null>(null);
const found = computed(() => details.value && comparePairs(details.value, props.stack));
let generation = 0;
watch(
  () => [props.name, prices.snapshot?.league, prices.snapshot?.pages?.[props.name]] as const,
  async () => {
    const mine = ++generation;
    details.value = null;
    const answer = await pairDetails(props.name);
    if (mine !== generation) return;
    details.value = answer;
  },
  { immediate: true },
);

watch(found, () => nextTick(() => emit("layout")));

const verdict = (v: Verdict, gap: string, sign: string) =>
  [v === "best" ? t("Best") : v === "worst" ? t("Worst") : "", gap && (gap.startsWith("<") ? gap : sign + gap)].filter(Boolean).join(" ");
/** Where to look when rounding changes a price too much: the stack's block when it says something. */
const roundingNote = (count: number) =>
  count === 1 && found.value?.groups.some((g) => g.count > 1 && g.judged)
    ? t("Rounding changes a price by more than 5%: see the stack below.")
    : t("Rounding changes a price by more than 5%: copy a larger stack to compare it.");
const whole = ({ n, short, forOne }: PairRate["whole"]) => (forOne ? t("{n}× for 1 {unit}", { n, unit: short }) : `${n} ${short}`);
</script>

<template>
  <section v-if="found" class="pane pairs">
    <h3>{{ t("Sell or buy with which currency?") }}</h3>
    <table>
      <thead>
        <tr>
          <th scope="col">{{ t("Currency") }}</th>
          <th scope="col">{{ t("Exact rate") }}</th>
          <th scope="col">{{ t("Rounded") }}</th>
          <template v-if="found.compared">
            <th scope="col">{{ t("To sell") }}</th>
            <th scope="col">{{ t("To buy") }}</th>
          </template>
        </tr>
      </thead>
      <tbody v-for="g in found.groups" :key="g.count">
        <tr class="group">
          <th scope="rowgroup" :colspan="found.compared ? 5 : 3">{{ g.count > 1 ? t("The stack ({n})", { n: g.count }) : t("Price of one") }}</th>
        </tr>
        <tr v-for="r in g.rows" :key="r.unit" :class="{ thin: r.thin }">
          <th scope="row">{{ t(r.name) }}</th>
          <td>{{ r.rate }}<small v-if="r.common !== r.rate">= {{ r.common }}</small></td>
          <td><b>{{ whole(r.whole) }}</b><small v-if="r.wholeCommon !== whole(r.whole)">= {{ r.wholeCommon }}</small></td>
          <td v-if="found.compared && (r.thin || r.distorted || g.same)" colspan="2">{{ r.thin ? t("Too few trades") : r.distorted ? t("Rounded too much") : t("Same price") }}</td>
          <template v-else-if="found.compared">
            <td><span :class="['verdict', r.sell]">{{ verdict(r.sell, r.sellGap, "−") }}</span></td>
            <td><span :class="['verdict', r.buy]">{{ verdict(r.buy, r.buyGap, "+") }}</span></td>
          </template>
        </tr>
        <tr v-if="g.distorted">
          <td class="note" colspan="5">{{ roundingNote(g.count) }}</td>
        </tr>
      </tbody>
    </table>
    <p v-if="!found.compared">{{ t("Too few trades to say which currency is best.") }}</p>
    <template v-else>
      <p>{{ t("Only whole currency can be traded: best and worst go by the rounded prices. To sell, best pays you the most; to buy, best costs you the least.") }}</p>
      <p v-if="found.close && found.groups.some((g) => g.judged)">{{ t("The exact rates are almost the same: the difference comes mostly from rounding.") }}</p>
    </template>
    <p class="source">{{ t("Rates from poe.ninja. The game's exchange can differ.") }}</p>
  </section>
</template>

<style scoped>
.pairs { padding-block: 0.5em; font-size: calc(var(--u) * 0.92); }
h3 { margin: 0 0 0.25em; font-size: calc(var(--u) * 1); }
p { margin: 0.25em 0 0; color: var(--text2); font-size: calc(var(--u) * 0.88); }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 0.2em 0.35em 0.2em 0; text-align: left; font-weight: 400; }
thead th { color: var(--text2); font-size: calc(var(--u) * 0.85); vertical-align: bottom; }
th:last-child, td:last-child { padding-right: 0; }
tbody th { font-weight: 700; font-size: calc(var(--u) * 0.86); }
.group th { padding-top: 0.45em; border-top: 1px solid var(--line); color: var(--text2); font-size: calc(var(--u) * 0.88); }
small { display: block; color: var(--muted); font-size: calc(var(--u) * 0.82); }
td { font-variant-numeric: tabular-nums; }
td:not([colspan]) { white-space: nowrap; }
.note { color: var(--text2); font-size: calc(var(--u) * 0.88); }
.thin, .source { color: var(--muted); }
.verdict { display: inline-block; white-space: nowrap; }
.verdict.best, .verdict.worst { padding: 0.05em 0.35em; border-radius: 6px; font-weight: 700; }
.verdict.best { background: var(--good-pane); color: var(--good); box-shadow: inset 0 0 0 1px var(--good-line); }
.verdict.worst { background: var(--bad-pane); color: var(--bad-text); box-shadow: inset 0 0 0 1px var(--bad-line); }
</style>
