<script setup lang="ts">
// Craft planner (fork feature): pick the item you want (base, item level, modifiers with a minimum
// tier) and get every known way to craft it, with steps, materials, chance and expected cost.
import { computed, ref, watch } from "vue";
import { gameName, modText, t } from "../i18n";
import { modData } from "../mod-data";
import { prices, priceLabel, valueLabel } from "../prices";
import { CURRENCIES, iconByName } from "../item/currency";
import { formatChance } from "../item/chances";
import type { ParsedItem } from "../item/parser";
import { planCraft, sortResults, type Plan, type PlanResult, type SortBy } from "../craft/planner";
import { BASE_ITEM } from "../craft/recipes";
import { simBase, type PoolMod } from "../craft/sim";
import { pickBlock, targetFromItem, type CraftTarget, type ModSource, type PickBlock } from "../craft/target";

const props = defineProps<{
  /** The item last copied in game (or pasted), to start from. */
  item?: ParsedItem | null;
  /** A target to load when the page opens ("Plan this craft"). */
  start?: CraftTarget | null;
  /** Price units picked in the options (empty: prices off). */
  units?: string[];
}>();

const baseName = ref("");
const itemLevel = ref(82);
/** Wanted families: "source|kind|type" -> worst tier accepted. */
const wanted = ref(new Map<string, number>());
const filter = ref("");
const sortBy = ref<SortBy>("cost");
const plan = ref<Plan | null>(null);
const running = ref(false);
const error = ref("");

/** Equipment bases (no flasks, waystones…), by name. */
const baseNames = computed(() =>
  Object.entries(modData.bases)
    .filter(([, b]) => b.domain === "item" || b.itemClass === "Jewel")
    .map(([name]) => name)
    .sort(),
);

interface FamilyRow {
  key: string;
  kind: "prefix" | "suffix";
  source?: ModSource;
  type: string;
  /** Tiers that can roll at this item level, best first. */
  tiers: PoolMod[];
  /** Mod groups its tiers use: two modifiers sharing one can't be on the same item. */
  groups: string[];
}

const sim = computed(() => (modData.bases[baseName.value] ? simBase({ baseName: baseName.value, itemLevel: itemLevel.value }, modData) : undefined));

const families = computed<FamilyRow[]>(() => {
  const rows = new Map<string, FamilyRow>();
  for (const m of sim.value?.pool ?? []) {
    // Regular modifiers without a known weight never roll in the simulation: not offered.
    if (!m.source && !m.weight) continue;
    const key = keyOf(m.source, m.kind, m.def.type);
    const row = rows.get(key) ?? { key, kind: m.kind, source: m.source, type: m.def.type, tiers: [], groups: [] };
    row.tiers.push(m);
    for (const g of m.def.groups) if (!row.groups.includes(g)) row.groups.push(g);
    rows.set(key, row);
  }
  return [...rows.values()]
    .map((r) => ({ ...r, tiers: r.tiers.sort((a, b) => a.tier - b.tier) }))
    .sort((a, b) => a.tiers[0].def.text.localeCompare(b.tiers[0].def.text));
});

const keyOf = (source: ModSource | undefined, kind: string, type: string) => `${source ?? ""}|${kind}|${type}`;

const shown = (kind: "prefix" | "suffix", source?: ModSource) =>
  families.value.filter(
    (f) => f.kind === kind && f.source === source && (!filter.value || label(f.tiers[0]).toLowerCase().includes(filter.value.toLowerCase())),
  );

/** The extra lists under each column: Abyss (desecration) and Conquerors of Wraeclast (Bloodmark). */
const GROUPS: { source?: ModSource; title: string }[] = [
  { title: "" },
  { source: "desecrated", title: "Desecrated (Abyssal bones)" },
  { source: "bloodforged", title: "Bloodforged (Bloodmark)" },
  { source: "emotion", title: "Liquid Emotions only (Potent)" },
];

const label = (m: PoolMod) => modText(m.def.text).replace(/\n/g, " / ") + (m.def.lord ? ` (${m.def.lord})` : "");

/** Families picked so far, and the most each side can take (3, or 2 on jewels). */
const picked = computed(() => families.value.filter((f) => wanted.value.has(f.key)));
const rareMax = computed(() => sim.value?.rareMax ?? 3);
/** Most a side can take: 3 (2 on jewels), one more with a picked Potent Liquid Contempt for that side. */
const sideMax = (kind: "prefix" | "suffix") =>
  rareMax.value + picked.value.filter((f) => f.source === "emotion" && f.tiers.some((m) => m.allows === kind)).length;
const pickedOn = (kind: "prefix" | "suffix") => picked.value.filter((f) => f.kind === kind).length;

/** Why a family can't be picked now (crafting rules), or undefined. */
const blockOf = (f: FamilyRow): PickBlock | undefined => (wanted.value.has(f.key) ? undefined : pickBlock(f, picked.value, sideMax));
const BLOCK_TEXT: Record<PickBlock, string> = {
  "side-full": "This side is full: {max} at most. Untick one to pick another.",
  "same-group": "Can't be on the same item as a modifier you picked (same modifier group).",
  "one-desecrated": "Only one Desecrated modifier per item.",
  "one-bloodforged": "Only one Bloodforged modifier per item (one Bloodmark).",
  "one-emotion": "Only one Liquid Emotion-only modifier per jewel (one crafted modifier).",
};
const blockText = (f: FamilyRow) => {
  const why = blockOf(f);
  return why ? t(BLOCK_TEXT[why], { max: sideMax(f.kind) }) : undefined;
};

// A new base or item level: picks that no longer exist there are dropped.
watch(families, (rows) => {
  const keys = new Set(rows.map((r) => r.key));
  if ([...wanted.value.keys()].some((k) => !keys.has(k))) wanted.value = new Map([...wanted.value].filter(([k]) => keys.has(k)));
});

function toggle(f: FamilyRow) {
  const next = new Map(wanted.value);
  if (!next.has(f.key) && blockOf(f)) return;
  if (next.has(f.key)) next.delete(f.key);
  else next.set(f.key, f.tiers[f.tiers.length - 1].tier);
  wanted.value = next;
}

function setTier(f: FamilyRow, e: Event) {
  const next = new Map(wanted.value);
  next.set(f.key, Number((e.target as HTMLSelectElement).value));
  wanted.value = next;
}

const target = computed<CraftTarget>(() => ({
  baseName: baseName.value,
  itemLevel: itemLevel.value,
  wanted: [...wanted.value.entries()].map(([key, minTier]) => {
    const [source, kind, ...rest] = key.split("|");
    return { kind: kind as "prefix" | "suffix", type: rest.join("|"), minTier, ...(source ? { source: source as ModSource } : {}) };
  }),
}));

function load(t: CraftTarget) {
  baseName.value = t.baseName;
  itemLevel.value = t.itemLevel;
  wanted.value = new Map(t.wanted.map((w) => [keyOf(w.source, w.kind, w.type), w.minTier]));
  plan.value = null;
}

function fromItem() {
  const t2 = props.item ? targetFromItem(props.item, modData) : undefined;
  error.value = t2 ? "" : t("The copied item isn't equipment the planner knows.");
  if (t2) load(t2);
}

watch(() => props.start, (s) => s && load(s), { immediate: true });
// A new base or level: the old results no longer apply.
watch([baseName, itemLevel], () => (plan.value = null));

async function run() {
  running.value = true;
  error.value = "";
  try {
    const values = prices.snapshot?.values;
    plan.value = await planCraft(target.value, modData, { priceOf: values ? (name) => values[name] : undefined });
  } catch (e) {
    error.value = String(e);
  } finally {
    running.value = false;
  }
}

const units = computed(() => props.units ?? []);
const hasCosts = computed(() => !!plan.value?.results.some((r) => r.cost !== undefined));
const results = computed(() => (plan.value ? sortResults(plan.value.results, hasCosts.value ? sortBy.value : "chance") : []));

const nameOf = (r: PlanResult) =>
  t(r.name, r.nameVars ? Object.fromEntries(Object.entries(r.nameVars).map(([k, v]) => [k, gameName(v)])) : undefined);
const stepText = (s: { text: string; vars?: Record<string, string | number> }) =>
  t(s.text, s.vars ? Object.fromEntries(Object.entries(s.vars).map(([k, v]) => [k, typeof v === "string" ? gameName(v) : v])) : undefined);

function chanceText(r: PlanResult): string {
  if (!r.successes) return t("Too rare to estimate: 0 in {n} attempts.", { n: r.trials });
  return t("{chance} per attempt (1 in {n})", { chance: formatChance(r.chance), n: Math.max(1, Math.round(1 / r.chance)) });
}

const amountText = (n: number) => (n >= 10 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, ""));
const materialName = (name: string) => (name === BASE_ITEM ? t("Base item ({base})", { base: baseName.value }) : gameName(name));
const materialIcon = (name: string) => CURRENCIES.find((c) => c.name === name)?.icon ?? (modData.icons[name] ? iconByName(name) : undefined);
const problemText = (p: { text: string; vars?: Record<string, string | number> }) => t(p.text, p.vars);
</script>

<template>
  <section class="planner">
    <h1>{{ t("Craft planner") }}</h1>
    <p class="hint">{{ t("Pick the item you want: the planner tries every known way to craft it and sums up chance, steps and materials.") }}</p>

    <div class="target">
      <label class="base">
        {{ t("Base") }}
        <input v-model="baseName" list="planner-bases" :placeholder="t('Type a base name')" />
        <datalist id="planner-bases"><option v-for="b in baseNames" :key="b" :value="b" /></datalist>
      </label>
      <label class="level">
        {{ t("Item level") }}
        <input v-model.number="itemLevel" type="number" min="1" max="100" />
      </label>
      <button :disabled="!item" @click="fromItem">{{ t("From copied item") }}</button>
    </div>

    <template v-if="sim">
      <input v-model="filter" class="filter" :placeholder="t('Filter modifiers')" />
      <div class="families">
        <div v-for="kind in (['prefix', 'suffix'] as const)" :key="kind" class="column">
          <h2>
            {{ t(kind === "prefix" ? "Prefixes" : "Suffixes") }}
            <span class="count" :class="{ full: pickedOn(kind) >= sideMax(kind) }">{{ pickedOn(kind) }}/{{ sideMax(kind) }}</span>
          </h2>
          <template v-for="group in GROUPS" :key="group.source ?? 'regular'">
            <h3 v-if="group.title && shown(kind, group.source).length" class="special">{{ t(group.title) }}</h3>
            <div
              v-for="f in shown(kind, group.source)"
              :key="f.key"
              class="family"
              :class="{ on: wanted.has(f.key), special: !!f.source, blocked: !!blockOf(f) }"
              :title="blockText(f)"
            >
              <label>
                <input type="checkbox" :checked="wanted.has(f.key)" :disabled="!!blockOf(f)" @change="toggle(f)" />
                <span>{{ label(f.tiers[0]) }}</span>
              </label>
              <select v-if="wanted.has(f.key)" :value="wanted.get(f.key)" :title="t('Worst tier accepted')" @change="setTier(f, $event)">
                <option v-for="m in f.tiers" :key="m.tier" :value="m.tier">
                  {{ t("Tier {tier} or better", { tier: m.tier }) }} — {{ label(m) }}
                </option>
              </select>
            </div>
          </template>
        </div>
      </div>

      <div class="actions">
        <button class="run" :disabled="running || wanted.size === 0" @click="run">
          {{ running ? t("Working it out…") : t("Find ways to craft it") }}
        </button>
        <label v-if="plan && hasCosts" class="sort">
          {{ t("Sort by") }}
          <select v-model="sortBy">
            <option value="cost">{{ t("Expected cost") }}</option>
            <option value="chance">{{ t("Chance per attempt") }}</option>
          </select>
        </label>
      </div>
    </template>

    <p v-if="error" class="error">{{ error }}</p>

    <template v-if="plan">
      <ul v-if="plan.problems.length" class="problems">
        <li v-for="(p, i) in plan.problems" :key="i">{{ problemText(p) }}</li>
      </ul>
      <p v-if="plan.results.length && !hasCosts" class="hint">{{ t("No prices loaded: sorted by chance. Turn prices on in the options to compare costs.") }}</p>
      <p v-if="plan.estimated" class="hint">{{ t("This base's weights are estimated from other item classes: the numbers are approximate.") }}</p>
      <p v-if="plan.results.length" class="hint">
        {{ t("Simulated from the known spawn weights (poe2db). Where weights are unknown (Desecrated, Bloodforged), each method says what it assumes.") }}
      </p>

      <details v-for="(r, i) in results" :key="r.id" class="result" :open="i === 0" :class="{ never: !r.successes }">
        <summary>
          <span class="rank">{{ i + 1 }}</span>
          <span class="name">{{ nameOf(r) }}</span>
          <span class="chance">{{ chanceText(r) }}</span>
          <span v-if="r.cost !== undefined && units.length" class="cost">{{ t("≈ {cost} per item", { cost: valueLabel(r.cost, units) }) }}</span>
        </summary>
        <h3>{{ t("Materials (average per finished item)") }}</h3>
        <ul class="materials">
          <li v-for="m in r.materials" :key="m.name">
            <img v-if="materialIcon(m.name)" :src="materialIcon(m.name)" alt="" />
            <span class="amount">{{ amountText(m.amount) }} ×</span>
            <span>{{ materialName(m.name) }}</span>
            <span v-if="m.price !== undefined && units.length" class="price">{{ priceLabel(m.name, units, m.amount) }}</span>
          </li>
        </ul>
        <p v-if="r.assumption" class="hint assumption">{{ stepText(r.assumption) }}</p>
        <p v-if="r.unpriced.length && r.cost !== undefined" class="hint">{{ t("Without a price (not in the cost): {names}.", { names: r.unpriced.map(gameName).join(", ") }) }}</p>
        <h3>{{ t("Steps") }}</h3>
        <ol class="steps">
          <li v-for="(s, k) in r.steps" :key="k">{{ stepText(s) }}</li>
        </ol>
      </details>
    </template>
  </section>
</template>

<style scoped>
.planner { display: flex; flex-direction: column; gap: 0.6rem; }
h1 { margin: 0; font-size: 1.25rem; color: #d8b36a; }
h2 { margin: 0 0 0.3rem; font-size: 0.95rem; color: #d8b36a; }
h3 { margin: 0.6rem 0 0.25rem; font-size: 0.85rem; color: #a59d8a; font-weight: 600; }
.hint { margin: 0; color: #8f8775; font-size: 0.82rem; }
.error { color: #e0675f; }
.target { display: flex; gap: 0.6rem; align-items: end; flex-wrap: wrap; }
.target label { display: flex; flex-direction: column; gap: 0.2rem; font-size: 0.82rem; color: #a59d8a; }
.target .base input { width: 16rem; }
.target .level input { width: 4.5rem; }
.filter { width: 100%; box-sizing: border-box; }
.families { display: grid; grid-template-columns: 1fr 1fr; gap: 0.8rem; max-height: 22rem; overflow-y: auto; padding-right: 0.3rem; }
.family { padding: 0.15rem 0.3rem; border-radius: 4px; }
.family.on { background: #1d1a14; }
.family.blocked { opacity: 0.4; }
.family.blocked label { cursor: not-allowed; }
.count { margin-left: 0.4rem; font-weight: 400; color: #8f8775; font-size: 0.85rem; }
.count.full { color: #2fd6a6; }
h3.special { margin-top: 0.7rem; color: #b98be0; }
.family.special label span { color: #c9b3e6; }
.assumption { color: #c9a35a; }
.family label { display: flex; gap: 0.4rem; align-items: flex-start; font-size: 0.84rem; cursor: pointer; }
.family select { margin: 0.2rem 0 0.2rem 1.5rem; max-width: calc(100% - 1.5rem); font-size: 0.8rem; }
.actions { display: flex; gap: 1rem; align-items: center; }
.run { padding: 0.45rem 1rem; font-weight: 600; }
.sort { display: flex; gap: 0.4rem; align-items: center; font-size: 0.85rem; color: #a59d8a; }
.problems { color: #e0675f; margin: 0; padding-left: 1.2rem; }
.result { border: 1px solid #2a251e; border-radius: 6px; padding: 0.4rem 0.7rem; background: #15120e; }
.result.never { opacity: 0.6; }
.result summary { display: flex; gap: 0.6rem; align-items: baseline; flex-wrap: wrap; cursor: pointer; }
.rank { color: #d8b36a; font-weight: 700; }
.name { flex: 1; font-weight: 600; color: #e8e2d0; }
.chance { color: #2fd6a6; font-size: 0.85rem; }
.cost { color: #d8b36a; font-size: 0.85rem; }
.materials { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.15rem; }
.materials li { display: flex; gap: 0.4rem; align-items: center; font-size: 0.85rem; }
.materials img { width: 1.3rem; height: 1.3rem; }
.amount { min-width: 3rem; text-align: right; color: #e8e2d0; }
.price { color: #8f8775; margin-left: auto; }
.steps { margin: 0; padding-left: 1.3rem; font-size: 0.85rem; display: flex; flex-direction: column; gap: 0.2rem; }
</style>
