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
import { BASE_ITEM, START_ITEM } from "../craft/recipes";
import { simBase, type PoolMod } from "../craft/sim";
import { pickBlock, startFromItem, targetFromItem, type CraftTarget, type ModSource, type PickBlock, type StartMod } from "../craft/target";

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
/** Start from the item you have (instead of a new Normal base). */
const startMode = ref(false);
/** The item you have now: "source|kind|type" -> its exact tier. */
const have = ref(new Map<string, number>());
/** Fractured and Desecrated lines of the item you have (known from a copied item). */
const haveFlags = ref(new Map<string, Pick<StartMod, "fractured" | "desecrated">>());
const haveRarity = ref<"Magic" | "Rare">("Rare");
/** Which item the lists tick: the one you want, or (start mode) the one you have now. */
const editing = ref<"wanted" | "have">("wanted");
const editingHave = computed(() => startMode.value && editing.value === "have");
/** The picks the lists show and change. */
const active = computed(() => (editingHave.value ? have.value : wanted.value));
function setActive(next: Map<string, number>) {
  if (editingHave.value) have.value = next;
  else wanted.value = next;
}
const sortBy = ref<SortBy>("cost");
const plan = ref<Plan | null>(null);
const running = ref(false);
/** Recipes simulated so far while running, out of how many. */
const progress = ref({ done: 0, total: 0 });
/** The target the shown results were worked out for. */
const plannedFor = ref("");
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

/** The extra lists under each column: Abyss and Altered Collarbone (desecration), essences, Bloodmark, Emotions. */
const GROUPS: { source?: ModSource; title: string }[] = [
  { title: "" },
  { source: "essence", title: "Essences only" },
  { source: "desecrated", title: "Desecrated (Abyssal bones)" },
  { source: "otherworldly", title: "Otherworldly (Altered Collarbone)" },
  { source: "bloodforged", title: "Bloodforged (Bloodmark)" },
  { source: "emotion", title: "Liquid Emotions only (Potent)" },
];

const label = (m: PoolMod) => modText(m.def.text).replace(/\n/g, " / ") + (m.def.lord ? ` (${m.def.lord})` : "");

/** Families picked so far, and the most each side can take (3, or 2 on jewels). */
const picked = computed(() => families.value.filter((f) => active.value.has(f.key)));
const rareMax = computed(() => sim.value?.rareMax ?? 3);
/** Most a side can take: 3 (2 on jewels), one more with a picked Potent Liquid Contempt for that side. */
const sideMax = (kind: "prefix" | "suffix") =>
  editingHave.value && haveRarity.value === "Magic" ? 1 : rareMax.value + picked.value.filter((f) => f.source === "emotion" && f.tiers.some((m) => m.allows === kind)).length;
const pickedOn = (kind: "prefix" | "suffix") => picked.value.filter((f) => f.kind === kind).length;

/** Why a family can't be picked now (crafting rules), or undefined. */
const blockOf = (f: FamilyRow): PickBlock | undefined => (active.value.has(f.key) ? undefined : pickBlock(f, picked.value, sideMax));
const BLOCK_TEXT: Record<PickBlock, string> = {
  "side-full": "This side is full: {max} at most. Untick one to pick another.",
  "same-group": "Can't be on the same item as a modifier you picked (same modifier group).",
  "one-desecrated": "Only one Desecrated or Otherworldly modifier per item (one bone).",
  "one-bloodforged": "Only one Bloodforged modifier per item (one Bloodmark).",
  "one-emotion": "Only one Liquid Emotion-only modifier per jewel (one crafted modifier).",
  "one-essence": "Only one essence-only modifier per item (one crafted modifier).",
};
const blockText = (f: FamilyRow) => {
  const why = blockOf(f);
  return why ? t(BLOCK_TEXT[why], { max: sideMax(f.kind) }) : undefined;
};

// A new base or item level: picks that no longer exist there are dropped.
watch(families, (rows) => {
  const keys = new Set(rows.map((r) => r.key));
  if ([...wanted.value.keys()].some((k) => !keys.has(k))) wanted.value = new Map([...wanted.value].filter(([k]) => keys.has(k)));
  if ([...have.value.keys()].some((k) => !keys.has(k))) have.value = new Map([...have.value].filter(([k]) => keys.has(k)));
});

function toggle(f: FamilyRow) {
  const next = new Map(active.value);
  if (!next.has(f.key) && blockOf(f)) return;
  if (next.has(f.key)) next.delete(f.key);
  else next.set(f.key, f.tiers[f.tiers.length - 1].tier);
  setActive(next);
}

/** Removes a chip: from the item you want, or from the item you have. */
function unpick(which: "wanted" | "have", key: string) {
  const map = which === "have" ? have : wanted;
  const next = new Map(map.value);
  next.delete(key);
  map.value = next;
}

/** Untick every modifier of the item you want (base and item level stay). */
function clearPicks(which: "wanted" | "have" = "wanted") {
  if (which === "have") {
    have.value = new Map();
    haveFlags.value = new Map();
  } else wanted.value = new Map();
}

/** The picked modifiers, for the summaries above the lists. */
const rowsOf = (map: Map<string, number>) =>
  families.value.filter((f) => map.has(f.key)).map((f) => ({ f, tier: map.get(f.key)!, best: f.tiers[0].tier, text: label(f.tiers[0]) }));
const pickedRows = computed(() => rowsOf(wanted.value));
const haveRows = computed(() => rowsOf(have.value));

/** The base has no modifier the simulation can roll (no known weights): nothing to pick. */
const noRegular = computed(() => !!sim.value && !families.value.some((f) => !f.source));

function setTier(f: FamilyRow, tier: number) {
  const next = new Map(active.value);
  next.set(f.key, tier);
  setActive(next);
}

/** The worst tier accepted for a picked family (the exact tier on the item you have), and its roll. */
const worstOf = (f: FamilyRow) => f.tiers.find((m) => m.tier === active.value.get(f.key)) ?? f.tiers[f.tiers.length - 1];

const splitKey = (key: string) => {
  const [source, kind, ...rest] = key.split("|");
  return { kind: kind as "prefix" | "suffix", type: rest.join("|"), ...(source ? { source: source as ModSource } : {}) };
};

const target = computed<CraftTarget>(() => ({
  baseName: baseName.value,
  itemLevel: itemLevel.value,
  wanted: [...wanted.value.entries()].map(([key, minTier]) => ({ ...splitKey(key), minTier })),
  ...(startMode.value && have.value.size
    ? {
        start: {
          rarity: haveRarity.value,
          mods: [...have.value.entries()].map(([key, tier]) => ({ ...splitKey(key), tier, ...haveFlags.value.get(key) })),
        },
      }
    : {}),
}));

function load(t: CraftTarget) {
  baseName.value = t.baseName;
  itemLevel.value = t.itemLevel;
  wanted.value = new Map(t.wanted.map((w) => [keyOf(w.source, w.kind, w.type), w.minTier]));
  if (t.start) {
    startMode.value = true;
    haveRarity.value = t.start.rarity;
    have.value = new Map(t.start.mods.map((m) => [keyOf(m.source, m.kind, m.type), m.tier]));
    haveFlags.value = new Map(t.start.mods.map((m) => [keyOf(m.source, m.kind, m.type), { fractured: m.fractured, desecrated: m.desecrated }]));
  }
  plan.value = null;
}

/**
 * From the copied item: the item you want (new base mode), or the item you have now (start mode; it is
 * also the item you want when nothing is picked there yet).
 */
function fromItem() {
  const item = props.item;
  if (startMode.value) {
    const s = item ? startFromItem(item, modData) : undefined;
    error.value = s ? "" : t("The copied item must be a Magic or Rare piece of equipment the planner knows.");
    if (!s) return;
    const sameBase = s.baseName === baseName.value;
    const wantedNow = sameBase ? [...wanted.value.entries()] : [];
    load({
      baseName: s.baseName,
      itemLevel: s.itemLevel,
      wanted: wantedNow.length ? wantedNow.map(([key, minTier]) => ({ ...splitKey(key), minTier })) : s.mods.map((m) => ({ kind: m.kind, type: m.type, minTier: m.tier, ...(m.source ? { source: m.source } : {}) })),
      start: { rarity: s.rarity, mods: s.mods },
    });
    editing.value = "wanted";
    return;
  }
  const t2 = item ? targetFromItem(item, modData) : undefined;
  error.value = t2 ? "" : t("The copied item isn't equipment the planner knows.");
  if (t2) load(t2);
}

/** Leaving start mode: the lists tick the item you want again. */
watch(startMode, (on) => {
  if (!on) editing.value = "wanted";
});

watch(() => props.start, (s) => s && load(s), { immediate: true });
/** The run whose results are shown: a new base or level drops the ones still coming in. */
let runId = 0;
// A new base or level: the old results no longer apply.
watch([baseName, itemLevel], () => {
  runId++;
  plan.value = null;
});

async function run() {
  running.value = true;
  progress.value = { done: 0, total: 0 };
  error.value = "";
  try {
    const values = prices.snapshot?.values;
    const id = ++runId;
    plannedFor.value = JSON.stringify(target.value);
    plan.value = null;
    const done = await planCraft(target.value, modData, {
      priceOf: values ? (name) => values[name] : undefined,
      // The methods worked out so far are shown at once (best first), the rest come in.
      onProgress: (count, total, sofar) => {
        progress.value = { done: count, total };
        if (id === runId) plan.value = { ...sofar, results: [...sofar.results], problems: [...sofar.problems] };
      },
    });
    if (id === runId) plan.value = done;
  } catch (e) {
    error.value = String(e);
  } finally {
    running.value = false;
  }
}

/** The modifiers changed since the results were worked out. */
const stale = computed(() => !!plan.value && plannedFor.value !== JSON.stringify(target.value));

const units = computed(() => props.units ?? []);
const hasCosts = computed(() => !!plan.value?.results.some((r) => r.cost !== undefined));
const results = computed(() => (plan.value ? sortResults(plan.value.results, hasCosts.value ? sortBy.value : "chance") : []));

const nameOf = (r: PlanResult) =>
  t(r.name, r.nameVars ? Object.fromEntries(Object.entries(r.nameVars).map(([k, v]) => [k, gameName(v)])) : undefined);
const stepText = (s: { text: string; vars?: Record<string, string | number> }) =>
  t(s.text, s.vars ? Object.fromEntries(Object.entries(s.vars).map(([k, v]) => [k, typeof v === "string" ? gameName(v) : v])) : undefined);

function chanceText(r: PlanResult): string {
  if (!r.successes) return t("Too rare to estimate: 0 in {n} attempts.", { n: r.trials });
  const n = Math.round(1 / r.chance);
  return n >= 2 ? t("{chance} per attempt (1 in {n})", { chance: formatChance(r.chance), n }) : t("{chance} per attempt", { chance: formatChance(r.chance) });
}

/** Width of the chance bar: the chance itself, at least a sliver when it ever worked. */
const chanceWidth = (r: PlanResult) => (r.successes ? `${Math.max(2, Math.round(r.chance * 100))}%` : "0%");
/** The materials shown on a closed method: the base item left out, in the order they are used. */
const preview = (r: PlanResult) => r.materials.filter((m) => m.name !== BASE_ITEM && materialIcon(m.name)).slice(0, 5);

const amountText = (n: number) => (n >= 10 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, ""));
const materialName = (name: string) =>
  name === BASE_ITEM ? t("Base item ({base})", { base: baseName.value }) : name === START_ITEM ? t("Your item ({base})", { base: baseName.value }) : gameName(name);
const iconOf = (name: string) => CURRENCIES.find((c) => c.name === name)?.icon ?? (modData.icons[name] ? iconByName(name) : undefined);
/** Greater and Perfect orbs have no icon of their own in the data: the regular orb's is shown. */
const materialIcon = (name: string) => iconOf(name) ?? iconOf(name.replace(/^(Greater|Perfect) /, ""));
/** "G" or "P" on the borrowed icon of a Greater or Perfect orb. */
const gradeMark = (name: string) => (!iconOf(name) && /^(Greater|Perfect) /.test(name) ? name[0] : undefined);
const problemText = (p: { text: string; vars?: Record<string, string | number> }) => t(p.text, p.vars);
</script>

<template>
  <section class="planner">
    <header>
      <h1>{{ t("Craft planner") }}</h1>
      <p class="hint">{{ t("Pick the item you want: the planner tries every known way to craft it and sums up chance, steps and materials.") }}</p>
    </header>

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
      <button class="ghost" :disabled="!item" :title="item ? undefined : t('Copy an item in game first (or paste one in the main window).')" @click="fromItem">
        {{ t("From copied item") }}
      </button>
    </div>

    <div class="mode">
      <span class="mode-label">{{ t("Start from") }}</span>
      <div class="seg" role="radiogroup" :aria-label="t('Start from')">
        <button type="button" role="radio" :class="{ on: !startMode }" :aria-checked="!startMode" @click="startMode = false">{{ t("A new base") }}</button>
        <button type="button" role="radio" :class="{ on: startMode }" :aria-checked="startMode" @click="startMode = true">{{ t("An item I have") }}</button>
      </div>
      <template v-if="startMode">
        <span class="mode-label">{{ t("Ticking") }}</span>
        <div class="seg" role="radiogroup" :aria-label="t('Ticking')">
          <button type="button" role="radio" :class="{ on: editing === 'wanted' }" :aria-checked="editing === 'wanted'" @click="editing = 'wanted'">{{ t("The item I want") }}</button>
          <button type="button" role="radio" :class="{ on: editing === 'have' }" :aria-checked="editing === 'have'" @click="editing = 'have'">{{ t("The item I have now") }}</button>
        </div>
        <div v-if="editing === 'have'" class="seg" role="radiogroup" :aria-label="t('Rarity')">
          <button type="button" role="radio" :class="{ on: haveRarity === 'Magic' }" :aria-checked="haveRarity === 'Magic'" @click="haveRarity = 'Magic'">{{ t("Magic") }}</button>
          <button type="button" role="radio" :class="{ on: haveRarity === 'Rare' }" :aria-checked="haveRarity === 'Rare'" @click="haveRarity = 'Rare'">{{ t("Rare") }}</button>
        </div>
      </template>
    </div>
    <p v-if="startMode" class="hint">
      {{ editingHave ? t("Tick the modifiers your item has now, at their exact tier (or use From copied item).") : t("Tick the modifiers you want. The planner goes on from your item instead of a new base.") }}
    </p>

    <template v-if="sim">
      <div v-if="startMode && haveRows.length" class="picked have" :class="{ editing: editingHave }">
        <span class="picked-title">{{ t("You have") }}</span>
        <span v-for="p in haveRows" :key="p.f.key" class="chip" :class="[p.f.kind, { special: !!p.f.source }]" :title="p.text">
          <span class="chip-text">{{ p.text }}</span>
          <span class="chip-tier">T{{ p.tier }}</span>
          <button class="chip-x" :title="t('Remove')" @click="unpick('have', p.f.key)">×</button>
        </span>
        <button class="link" @click="clearPicks('have')">{{ t("Clear all") }}</button>
      </div>
      <div v-if="pickedRows.length" class="picked" :class="{ editing: startMode && !editingHave }">
        <span class="picked-title">{{ startMode ? t("You want") : t("Your item") }}</span>
        <span v-for="p in pickedRows" :key="p.f.key" class="chip" :class="[p.f.kind, { special: !!p.f.source }]" :title="p.text">
          <span class="chip-text">{{ p.text }}</span>
          <span class="chip-tier">{{ p.tier === p.best ? `T${p.tier}` : `T${p.tier}+` }}</span>
          <button class="chip-x" :title="t('Remove')" @click="unpick('wanted', p.f.key)">×</button>
        </span>
        <button class="link" @click="clearPicks('wanted')">{{ t("Clear all") }}</button>
      </div>

      <div class="filter">
        <input v-model="filter" :placeholder="t('Filter modifiers')" />
        <button v-if="filter" class="filter-x" :title="t('Clear the filter')" @click="filter = ''">×</button>
      </div>
      <p v-if="noRegular" class="hint warn">
        {{ t("No modifier of this base has a known spawn weight, so the planner can't simulate it. Try another base of the same kind.") }}
      </p>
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
              :class="{ on: active.has(f.key), special: !!f.source, blocked: !!blockOf(f) }"
              :title="blockText(f)"
            >
              <label>
                <input type="checkbox" :checked="active.has(f.key)" :disabled="!!blockOf(f)" @change="toggle(f)" />
                <span>{{ label(f.tiers[0]) }}</span>
              </label>
              <div v-if="active.has(f.key)" class="tiers">
                <div class="tier-row" role="radiogroup" :aria-label="editingHave ? t('Tier on your item') : t('Worst tier accepted')">
                  <span class="tier-label">{{ editingHave ? t("Tier") : t("Min. tier") }}</span>
                  <button
                    v-for="m in f.tiers"
                    :key="m.tier"
                    type="button"
                    role="radio"
                    class="tier"
                    :class="{ ok: !editingHave && m.tier <= worstOf(f).tier, sel: m.tier === worstOf(f).tier }"
                    :aria-checked="m.tier === worstOf(f).tier"
                    :title="`${editingHave ? t('Tier {tier}', { tier: m.tier }) : t('Tier {tier} or better', { tier: m.tier })}: ${label(m)}`"
                    @click="setTier(f, m.tier)"
                  >
                    {{ m.tier }}
                  </button>
                </div>
                <div class="tier-text">
                  {{ editingHave ? t("Your item has:") : worstOf(f).tier === f.tiers[0].tier ? t("Only the best tier:") : t("Worst accepted:") }} <b>{{ label(worstOf(f)) }}</b>
                </div>
              </div>
            </div>
          </template>
          <p v-if="!shown(kind).length && filter" class="hint">{{ t("Nothing matches the filter.") }}</p>
        </div>
      </div>

      <div class="actions">
        <button class="run" :class="{ busy: running }" :disabled="running || wanted.size === 0 || (startMode && have.size === 0)" @click="run">
          <span v-if="running" class="spinner" aria-hidden="true" />
          {{ running ? t("Working it out…") : t("Find ways to craft it") }}
        </button>
        <div v-if="running && progress.total" class="progress" :title="t('{done} of {total} methods', progress)">
          <div class="bar" :style="{ width: `${Math.round((progress.done / progress.total) * 100)}%` }" />
          <span>{{ t("{done} of {total} methods", progress) }}</span>
        </div>
        <span v-else-if="!wanted.size" class="hint">{{ t("Tick at least one modifier.") }}</span>
        <span v-else-if="startMode && !have.size" class="hint">{{ t("Tick the modifiers your item has now.") }}</span>
        <div v-if="plan && hasCosts && !running" class="sort">
          {{ t("Sort by") }}
          <div class="seg" role="radiogroup" :aria-label="t('Sort by')">
            <button type="button" role="radio" :class="{ on: sortBy === 'cost' }" :aria-checked="sortBy === 'cost'" @click="sortBy = 'cost'">
              {{ t("Expected cost") }}
            </button>
            <button type="button" role="radio" :class="{ on: sortBy === 'chance' }" :aria-checked="sortBy === 'chance'" @click="sortBy = 'chance'">
              {{ t("Chance per attempt") }}
            </button>
          </div>
        </div>
      </div>
    </template>

    <p v-if="error" class="error">{{ error }}</p>

    <template v-if="plan">
      <p v-if="stale" class="hint warn">{{ t("You changed the modifiers: these results are for the previous pick. Run it again to update them.") }}</p>
      <ul v-if="plan.problems.length" class="problems">
        <li v-for="(p, i) in plan.problems" :key="i">{{ problemText(p) }}</li>
      </ul>
      <div class="notes">
        <p v-if="plan.results.length && !hasCosts" class="hint">{{ t("No prices loaded: sorted by chance. Turn prices on in the options to compare costs.") }}</p>
        <p v-if="plan.estimated" class="hint">{{ t("This base's weights are estimated from other item classes: the numbers are approximate.") }}</p>
        <p v-if="plan.results.length" class="hint">
          {{ t("Simulated from the known spawn weights (poe2db). Where weights are unknown (Desecrated, Bloodforged), each method says what it assumes.") }}
        </p>
      </div>

      <div class="results" :class="{ stale }">
        <details v-for="(r, i) in results" :key="r.id" class="result" :open="i === 0" :class="{ never: !r.successes, best: i === 0 && !!r.successes }">
          <summary>
            <span class="rank">{{ i + 1 }}</span>
            <div class="head">
              <div class="title">
                <span class="name">{{ nameOf(r) }}</span>
                <span v-if="i === 0 && r.successes && !running" class="badge">{{ t(hasCosts && sortBy === "cost" ? "Cheapest" : "Most likely") }}</span>
              </div>
              <div class="meta">
                <span class="meter" :title="chanceText(r)"><span :style="{ width: chanceWidth(r) }" /></span>
                <span class="chance">{{ chanceText(r) }}</span>
                <span v-if="r.cost !== undefined && units.length" class="cost">{{ t("≈ {cost} per item", { cost: valueLabel(r.cost, units) }) }}</span>
                <span class="mini">
                  <span v-for="m in preview(r)" :key="m.name" :title="materialName(m.name)">
                    <span class="icon small"><img :src="materialIcon(m.name)" alt="" /><b v-if="gradeMark(m.name)">{{ gradeMark(m.name) }}</b></span>{{ amountText(m.amount) }}
                  </span>
                </span>
              </div>
            </div>
          </summary>
          <div class="body">
            <div>
              <h3>{{ t("Materials (average per finished item)") }}</h3>
              <ul class="materials">
                <li v-for="m in r.materials" :key="m.name">
                  <span class="icon"><img v-if="materialIcon(m.name)" :src="materialIcon(m.name)" alt="" /><b v-if="gradeMark(m.name)">{{ gradeMark(m.name) }}</b></span>
                  <span class="amount">{{ amountText(m.amount) }} ×</span>
                  <span>{{ materialName(m.name) }}</span>
                  <span v-if="m.price !== undefined && units.length" class="price">{{ priceLabel(m.name, units, m.amount) }}</span>
                </li>
              </ul>
              <p v-if="r.unpriced.length && r.cost !== undefined" class="hint">{{ t("Without a price (not in the cost): {names}.", { names: r.unpriced.map(gameName).join(", ") }) }}</p>
            </div>
            <div>
              <h3>{{ t("Steps") }}</h3>
              <ol class="steps">
                <li v-for="(s, k) in r.steps" :key="k">{{ stepText(s) }}</li>
              </ol>
            </div>
          </div>
          <p v-if="r.assumption" class="hint assumption">{{ stepText(r.assumption) }}</p>
        </details>
      </div>
    </template>
  </section>
</template>

<style scoped>
.planner { display: flex; flex-direction: column; gap: 0.7rem; color-scheme: dark; }
header { display: flex; flex-direction: column; gap: 0.15rem; }
h1 { margin: 0; font-size: 1.25rem; color: #d8b36a; }
h2 { margin: 0 0 0.3rem; font-size: 0.95rem; color: #d8b36a; position: sticky; top: 0; background: #14110e; padding: 0.2rem 0; z-index: 1; }
h3 { margin: 0.5rem 0 0.25rem; font-size: 0.8rem; color: #a59d8a; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
.hint { margin: 0; color: #8f8775; font-size: 0.82rem; }
.hint.warn { color: #c9a35a; }
.error { color: #e0675f; margin: 0; }

/* Form controls in the app's colours (the webview's defaults are white). */
input:not([type="checkbox"]), select {
  background: #1e1a15; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 4px; padding: 0.25rem 0.45rem; font: inherit; font-size: 0.85rem;
}
input:not([type="checkbox"]):focus, select:focus { outline: none; border-color: #8a7c60; }
input::placeholder { color: #6b604c; }
/* Checkboxes drawn in the app's style: a dark box, gold with a tick when on. */
input[type="checkbox"] {
  appearance: none; flex: none; position: relative; width: 1rem; height: 1rem; margin: 0.05rem 0 0;
  border: 1.5px solid #5a5040; border-radius: 4px; background: #1a1611; cursor: pointer;
  transition: background 0.12s, border-color 0.12s, box-shadow 0.12s;
}
input[type="checkbox"]::after {
  content: ""; position: absolute; left: 0.28rem; top: 0.08rem; width: 0.25rem; height: 0.5rem;
  border: solid #14110e; border-width: 0 2px 2px 0; transform: rotate(45deg) scale(0); transition: transform 0.12s;
}
input[type="checkbox"]:checked { background: #d8b36a; border-color: #d8b36a; }
input[type="checkbox"]:checked::after { transform: rotate(45deg) scale(1); }
.family:hover input[type="checkbox"]:not(:disabled):not(:checked) { border-color: #a8925f; }
input[type="checkbox"]:focus-visible { outline: none; box-shadow: 0 0 0 2px #14110e, 0 0 0 3.5px #d8b36a; }
input[type="checkbox"]:disabled { cursor: not-allowed; background: #15120e; border-color: #3a342a; }
.family.special input[type="checkbox"]:checked { background: #b98be0; border-color: #b98be0; }
.family.special:hover input[type="checkbox"]:not(:disabled):not(:checked) { border-color: #9a7cc0; }
/* Buttons: raised dark by default, gold for the main action. */
button {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem;
  background: linear-gradient(#3b342a, #2c261e); color: #e8e2d0; border: 1px solid #5a5040; border-radius: 6px;
  padding: 0.3rem 0.85rem; cursor: pointer; font: inherit; font-size: 0.85rem;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 1px 2px rgba(0, 0, 0, 0.4);
  transition: border-color 0.12s, color 0.12s, background 0.12s, transform 0.05s;
}
button:hover:not(:disabled) { border-color: #a8925f; color: #f3e6c4; }
button:active:not(:disabled) { transform: translateY(1px); box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.4); }
button:focus-visible { outline: none; box-shadow: 0 0 0 2px #14110e, 0 0 0 3.5px #d8b36a; }
button:disabled { opacity: 0.45; cursor: not-allowed; }
button.ghost { background: transparent; box-shadow: none; }
button.link { background: none; border: none; box-shadow: none; padding: 0; color: #d8b36a; font-size: 0.8rem; }
button.link:hover { text-decoration: underline; }

.target { display: flex; gap: 0.6rem; align-items: end; flex-wrap: wrap; }
.target label { display: flex; flex-direction: column; gap: 0.2rem; font-size: 0.8rem; color: #a59d8a; }
.target .base input { width: 17rem; }
.target .level input { width: 4.5rem; }

.picked { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; padding: 0.45rem 0.55rem; border: 1px solid #2a251e; border-radius: 6px; background: #17140f; }
.picked-title { font-size: 0.8rem; color: #a59d8a; margin-right: 0.2rem; }
.chip { display: inline-flex; align-items: center; gap: 0.3rem; max-width: 100%; padding: 0.1rem 0.15rem 0.1rem 0.5rem; border-radius: 999px; font-size: 0.78rem; background: #221d16; border: 1px solid #3a342a; }
.chip::before { content: ""; flex: none; width: 0.45rem; height: 0.45rem; border-radius: 50%; }
.chip.prefix::before { background: #6f9bd1; }
.chip.suffix::before { background: #d18f6f; }
.chip.special .chip-text { color: #c9b3e6; }
.chip-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 17rem; }
.chip-tier { color: #d8b36a; font-weight: 600; }
.chip-x { background: none; border: none; box-shadow: none; color: #8f8775; padding: 0 0.35rem; font-size: 0.95rem; line-height: 1; }
.chip-x:hover { color: #e0675f; }

.filter { position: relative; }
.filter input { width: 100%; box-sizing: border-box; padding-right: 1.8rem; }
.filter-x { position: absolute; right: 0.25rem; top: 50%; transform: translateY(-50%); background: none; border: none; box-shadow: none; color: #8f8775; padding: 0 0.3rem; font-size: 1rem; }
.filter-x:hover { color: #e8e2d0; }
.filter-x:active:not(:disabled) { transform: translateY(-50%); box-shadow: none; }

.families {
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0.4rem 1rem;
  max-height: 22rem; overflow-y: auto; padding: 0 0.3rem 0.3rem 0; border-bottom: 1px solid #2a251e;
}
.column { min-width: 0; }
.family { padding: 0.15rem 0.3rem; border-radius: 4px; }
.family:hover:not(.blocked) { background: #1a1611; }
.family.on { background: #221d14; box-shadow: inset 2px 0 0 #d8b36a; }
.family.blocked { opacity: 0.4; }
.family.blocked label { cursor: not-allowed; }
.family label { display: flex; gap: 0.5rem; align-items: flex-start; font-size: 0.84rem; cursor: pointer; }
/* Minimum tier: one pill per tier, the accepted ones lit up to the worst picked. */
.tiers { margin: 0.3rem 0 0.25rem 1.5rem; display: flex; flex-direction: column; gap: 0.25rem; }
.tier-row { display: flex; flex-wrap: wrap; gap: 0.2rem; align-items: center; }
.tier-label { font-size: 0.72rem; color: #8f8775; margin-right: 0.2rem; text-transform: uppercase; letter-spacing: 0.04em; }
.tier {
  min-width: 1.55rem; height: 1.35rem; padding: 0 0.3rem; border-radius: 4px; font-size: 0.75rem; font-weight: 600;
  background: #1a1611; border: 1px solid #3a342a; color: #8f8775; box-shadow: none;
}
.tier.ok { background: #3a2f1a; border-color: #6b5a33; color: #e6cf98; }
.tier.sel { background: #d8b36a; border-color: #d8b36a; color: #14110e; }
.tier:hover:not(.sel) { border-color: #a8925f; color: #f3e6c4; }
.family.special .tier.ok { background: #2c2238; border-color: #5d4a78; color: #d9c5f0; }
.family.special .tier.sel { background: #b98be0; border-color: #b98be0; color: #14110e; }
.tier-text { font-size: 0.75rem; color: #8f8775; }
.tier-text b { font-weight: 500; color: #c9c2ad; }
.count { margin-left: 0.4rem; font-weight: 400; color: #8f8775; font-size: 0.85rem; }
.count.full { color: #2fd6a6; }
.mode { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.6rem; margin: 0.6rem 0 0.2rem; }
.mode-label { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.05em; opacity: 0.7; }
.picked + .picked { margin-top: 0.35rem; }
.picked.have .chip { border-style: dashed; }
.picked.editing { border-color: #a8925f; }
h3.special { margin-top: 0.7rem; color: #b98be0; text-transform: none; letter-spacing: 0; }
.family.special label span { color: #c9b3e6; }

.actions { display: flex; gap: 0.8rem; align-items: center; flex-wrap: wrap; }
.run {
  padding: 0.5rem 1.3rem; font-size: 0.9rem; font-weight: 700; letter-spacing: 0.02em; color: #1a140c;
  background: linear-gradient(#ecd08f, #c79d53); border-color: #ecd08f;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 2px 8px rgba(216, 179, 106, 0.18);
}
.run:hover:not(:disabled) { background: linear-gradient(#f3dba3, #d2a961); color: #1a140c; border-color: #f3dba3; }
.run:disabled { opacity: 1; background: #2a251e; border-color: #3a342a; color: #6b604c; box-shadow: none; }
.run.busy { background: linear-gradient(#3b342a, #2c261e); border-color: #6b5a33; color: #d8b36a; }
.spinner { width: 0.85rem; height: 0.85rem; border-radius: 50%; border: 2px solid #6b5a33; border-top-color: #d8b36a; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.seg { display: inline-flex; border: 1px solid #3a342a; border-radius: 6px; overflow: hidden; background: #17140f; }
.seg button { border: none; border-radius: 0; background: transparent; box-shadow: none; padding: 0.25rem 0.7rem; font-size: 0.8rem; color: #a59d8a; }
.seg button + button { border-left: 1px solid #3a342a; }
.seg button.on { background: #d8b36a; color: #14110e; font-weight: 600; }
.progress { position: relative; flex: 1; max-width: 16rem; height: 1.3rem; border: 1px solid #3a342a; border-radius: 4px; overflow: hidden; background: #17140f; }
.progress .bar { position: absolute; inset: 0 auto 0 0; background: #1d4a3f; transition: width 0.2s; }
.progress span { position: relative; display: block; text-align: center; font-size: 0.75rem; line-height: 1.3rem; color: #c9c2ad; }
.sort { display: flex; gap: 0.4rem; align-items: center; font-size: 0.85rem; color: #a59d8a; margin-left: auto; }

.notes { display: flex; flex-direction: column; gap: 0.2rem; }
.problems { color: #e0675f; margin: 0; padding-left: 1.2rem; }
.results { display: flex; flex-direction: column; gap: 0.4rem; }
.results.stale { opacity: 0.55; }
.result { border: 1px solid #2a251e; border-radius: 6px; background: #15120e; }
.result[open] { border-color: #3a342a; }
.result.best { border-color: #6b5a33; }
.result.never { opacity: 0.6; }
.result summary { display: flex; gap: 0.6rem; align-items: flex-start; padding: 0.45rem 0.7rem; cursor: pointer; list-style: none; }
.result summary::-webkit-details-marker { display: none; }
.result summary:hover { background: #1a1611; }
.rank { flex: none; width: 1.5rem; height: 1.5rem; border-radius: 50%; display: grid; place-items: center; background: #2a251e; color: #d8b36a; font-weight: 700; font-size: 0.8rem; }
.result.best .rank { background: #d8b36a; color: #14110e; }
.head { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.25rem; }
.title { display: flex; gap: 0.5rem; align-items: baseline; flex-wrap: wrap; }
.name { font-weight: 600; color: #e8e2d0; }
.badge { font-size: 0.7rem; padding: 0 0.4rem; border-radius: 999px; border: 1px solid #6b5a33; color: #d8b36a; }
.meta { display: flex; gap: 0.6rem; align-items: center; flex-wrap: wrap; font-size: 0.82rem; }
.meter { width: 4.5rem; height: 0.4rem; border-radius: 999px; background: #2a251e; overflow: hidden; }
.meter span { display: block; height: 100%; background: #2fd6a6; }
.chance { color: #2fd6a6; }
.cost { color: #d8b36a; font-weight: 600; }
.mini { display: inline-flex; gap: 0.5rem; margin-left: auto; color: #a59d8a; }
.mini span { display: inline-flex; align-items: center; gap: 0.1rem; }

.result[open] .mini { display: none; }
.body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); gap: 1rem; padding: 0 0.7rem 0.5rem 2.8rem; }
.materials { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.15rem; }
.materials li { display: flex; gap: 0.4rem; align-items: center; font-size: 0.84rem; }
.icon { position: relative; flex: none; width: 1.3rem; height: 1.3rem; }
.icon.small { width: 1.05rem; height: 1.05rem; }
.icon img { width: 100%; height: 100%; }
.icon b { position: absolute; right: -0.2rem; bottom: -0.15rem; font-size: 0.6rem; line-height: 1; padding: 0.05rem 0.15rem; border-radius: 3px; background: #14110e; color: #d8b36a; }
.amount { min-width: 2.6rem; text-align: right; color: #e8e2d0; }
.price { color: #8f8775; margin-left: auto; }
.steps { margin: 0; padding-left: 1.2rem; font-size: 0.84rem; display: flex; flex-direction: column; gap: 0.25rem; color: #c9c2ad; }
.steps li::marker { color: #d8b36a; }
.assumption { color: #c9a35a; padding: 0 0.7rem 0.5rem 2.8rem; }
</style>
