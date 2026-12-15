<script setup lang="ts">
// Price check in the overlay: the item as rows to tick (defences or DPS, totals, implicits,
// prefixes, suffixes), each with its lowest value, pre-ticked by tier; then one click opens the
// search on the official trade site. LazyPoe2 sends no request to the trade site itself.
import { computed, nextTick, ref, watch } from "vue";
import { openUrl } from "@tauri-apps/plugin-opener";
import { modData } from "../mod-data";
import { t } from "../i18n";
import type { ParsedItem } from "../item/parser";
import {
  DEFAULT_TRADE_OPTIONS,
  presetPicks,
  SALE_TYPES,
  tradeQuery,
  tradeRows,
  tradeUrl,
  type Picks,
  type Preset,
  type RowGroup,
  type TradeOptions,
  type TradeRow,
} from "../item/trade";
import { debugLog } from "../debug";

const props = defineProps<{ item: ParsedItem; options?: Partial<TradeOptions>; league: string }>();
const emit = defineEmits<{ back: []; layout: [] }>();

const opts = computed<TradeOptions>(() => ({ ...DEFAULT_TRADE_OPTIONS, ...props.options }));
const found = computed(() => tradeRows(props.item, modData));
const sameBase = ref(opts.value.sameBase);
const preset = ref<Preset>("similar");
const picks = ref<Picks>({});

function apply(p: Preset) {
  preset.value = p;
  picks.value = presetPicks(found.value, p, { ...opts.value, sameBase: sameBase.value });
}
// A new item: back to the options' defaults.
watch(
  found,
  () => {
    sameBase.value = opts.value.sameBase;
    apply("similar");
  },
  { immediate: true },
);
watch([picks, sameBase], () => nextTick(() => emit("layout")), { deep: true });

const GROUPS: { id: RowGroup; title: string }[] = [
  { id: "weapon", title: "Weapon" },
  { id: "defence", title: "Defences" },
  { id: "total", title: "Totals" },
  { id: "implicit", title: "Implicit" },
  { id: "prefix", title: "Prefixes" },
  { id: "suffix", title: "Suffixes" },
  { id: "unique", title: "Modifiers" },
];
const groups = computed(() =>
  GROUPS.map((g) => ({ ...g, rows: found.value.rows.filter((r) => r.group === g.id) })).filter((g) => g.rows.length),
);

const labelOf = (r: TradeRow) => found.value.rows.find((x) => x.key === r.key)?.label ?? r.key;
/** "counted in Evasion Rating", for a modifier searched through a total or a defence. */
const countedIn = (r: TradeRow) =>
  r.partOf?.length ? t("Counted in {totals}", { totals: r.partOf.map((k) => t(labelOf({ key: k } as TradeRow))).join(", ") }) : "";

/** A total or a defence shows its value; a modifier line already has it. */
const isComputed = (r: TradeRow) => r.group === "weapon" || r.group === "defence" || r.group === "total";
const shownValue = (r: TradeRow) => (Number.isInteger(r.value) ? r.value : r.value.toFixed(1));

/** Slider bounds: the tier's roll range, or half the value up to the value. */
function bounds(r: TradeRow): [number, number] | null {
  if (r.flag || r.value <= 0) return null;
  const min = picks.value[r.key]?.min ?? r.value;
  if (r.range) return [Math.min(r.range[0], r.value, min), Math.max(r.range[1], r.value)];
  return [Math.min(Math.floor(r.value / 2), min), Math.ceil(r.value)];
}
const step = (r: TradeRow) => (r.value < 10 ? 0.1 : 1);

function toggle(r: TradeRow) {
  const p = picks.value[r.key];
  picks.value[r.key] = { ...p, checked: !p.checked };
}
function setMin(r: TradeRow, raw: string) {
  const p = picks.value[r.key];
  const n = raw.trim() === "" ? undefined : Number(raw.replace(",", "."));
  if (p.max !== undefined && r.value < 0) picks.value[r.key] = { ...p, max: n, checked: true };
  else picks.value[r.key] = { ...p, min: n, checked: true };
}

const checkedCount = computed(() => found.value.rows.filter((r) => picks.value[r.key]?.checked).length);
const saleLabel = computed(() => t(SALE_TYPES.find((s) => s.id === opts.value.saleType)?.label ?? ""));

defineExpose({ search });
async function search() {
  const options = { ...opts.value, sameBase: sameBase.value };
  const query = tradeQuery(found.value, picks.value, options, props.item);
  debugLog(`price check search in ${props.league}: ${JSON.stringify(query)}`);
  await openUrl(tradeUrl(query, props.league));
}
</script>

<template>
  <section class="trade">
    <header class="head">
      <h2>{{ item.name ?? item.baseLabel ?? item.baseType }}</h2>
      <p class="meta">{{ t("Price check") }} · {{ league }} · {{ saleLabel }}</p>
    </header>

    <div class="presets">
      <button :class="{ active: preset === 'similar' }" :title="t('The good tiers, values a bit lowered (Options → Price check)')" @click="apply('similar')">
        {{ t("Similar") }}
      </button>
      <button :class="{ active: preset === 'exact' }" :title="t('Every modifier, at its exact value')" @click="apply('exact')">{{ t("Exact") }}</button>
      <button :class="{ active: preset === 'base' }" :title="t('Nothing ticked: the base alone')" @click="apply('base')">{{ t("Base only") }}</button>
    </div>
    <label v-if="!found.unique && found.category" class="check base">
      <input v-model="sameBase" type="checkbox" />
      {{ t("Only {base}", { base: found.base }) }}
    </label>

    <div v-for="g in groups" :key="g.id" class="group">
      <h3>{{ t(g.title) }}</h3>
      <div
        v-for="r in g.rows"
        :key="r.key"
        class="row"
        :class="{ on: picks[r.key]?.checked, covered: r.partOf?.length && !picks[r.key]?.checked }"
        :title="countedIn(r)"
      >
        <label class="line">
          <input type="checkbox" :checked="picks[r.key]?.checked" @change="toggle(r)" />
          <span class="text">
            <template v-if="isComputed(r)">{{ t(r.label) }}: <strong>{{ shownValue(r) }}</strong></template>
            <template v-else>{{ r.label }}</template>
            <span v-if="r.note" class="note">{{ r.note }}</span>
          </span>
          <span v-if="r.tier" class="tier">T{{ r.tier }}</span>
          <input
            v-if="!r.flag"
            class="min"
            type="number"
            :step="step(r)"
            :value="r.value < 0 ? picks[r.key]?.max : picks[r.key]?.min"
            :title="t(r.value < 0 ? 'Highest value searched' : 'Lowest value searched')"
            @change="setMin(r, ($event.target as HTMLInputElement).value)"
            @click.stop
          />
        </label>
        <input
          v-if="picks[r.key]?.checked && bounds(r)"
          class="slider"
          type="range"
          :min="bounds(r)![0]"
          :max="bounds(r)![1]"
          :step="step(r)"
          :value="picks[r.key]?.min"
          @input="setMin(r, ($event.target as HTMLInputElement).value)"
        />
        <p v-if="r.partOf?.length && !picks[r.key]?.checked" class="counted">{{ countedIn(r) }}</p>
      </div>
    </div>

    <p v-if="found.unknown.length" class="unknown">{{ t("Not on the trade site:") }} {{ found.unknown.join(" · ") }}</p>

    <footer class="actions">
      <button class="primary" @click="search">{{ t("Search on the trade site") }} ({{ checkedCount }})</button>
      <button @click="emit('back')">{{ t("Back to the mods") }}</button>
    </footer>
  </section>
</template>

<style scoped>
.trade { display: flex; flex-direction: column; gap: 0.3rem; }
.head h2 { margin: 0; font-size: 1.15em; color: #e8c477; }
.meta { margin: 0.1rem 0 0.2rem; color: #8a8170; font-size: 0.8em; }
.presets { display: flex; gap: 0.3rem; }
.presets button, .actions button {
  background: #1e1a15; color: #c9c2ad; border: 1px solid #3a342a; border-radius: 4px; padding: 0.2rem 0.6rem; cursor: pointer; font: inherit; font-size: 0.85em;
}
.presets button.active { border-color: #2fd6a6; color: #2fd6a6; }
.check { display: flex; align-items: center; gap: 0.4rem; color: #c9c2ad; font-size: 0.85em; cursor: pointer; }
.group h3 { margin: 0.5rem 0 0.15rem; font-size: 0.8em; text-transform: uppercase; letter-spacing: 0.05em; color: #8a7c60; }
.row { padding: 0.15rem 0.3rem; border-radius: 3px; }
.row.on { background: #1f2a24; }
.row.covered { opacity: 0.55; }
.line { display: flex; align-items: center; gap: 0.4rem; cursor: pointer; }
.text { flex: 1; color: var(--current-mods, #8888ff); font-size: 0.9em; line-height: 1.25; }
.row .text strong { color: #e8e2d0; }
.group:has(h3) .row:not(.on) .text { color: #a59e8a; }
.note { margin-left: 0.3rem; font-size: 0.75em; color: #8a8170; border: 1px solid #3a342a; border-radius: 3px; padding: 0 0.2rem; }
.tier { font-size: 0.75em; color: #d8b36a; border: 1px solid #5a4a2a; border-radius: 3px; padding: 0 0.25rem; }
.min {
  width: 4.2rem; background: #17140f; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 3px; padding: 0.1rem 0.25rem; font: inherit; font-size: 0.85em; text-align: right;
}
.slider { width: calc(100% - 1.6rem); margin: 0.1rem 0 0.1rem 1.4rem; accent-color: #2fd6a6; display: block; }
.counted { margin: 0 0 0 1.6rem; font-size: 0.72em; color: #8a8170; }
.unknown { color: #8a8170; font-size: 0.75em; margin: 0.3rem 0 0; }
.actions { display: flex; gap: 0.4rem; margin-top: 0.5rem; }
.actions .primary { flex: 1; background: #1f3a2f; color: #2fd6a6; border-color: #2fd6a6; font-weight: 600; }
</style>
