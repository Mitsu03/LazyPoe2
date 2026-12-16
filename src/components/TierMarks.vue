<script setup lang="ts">
// The item check's three marks on a modifier, as in the map check (⛔ low, ⚠ fair, ★ good), each
// with its tier range: "from" and "to" boxes (one filled = that tier only, none = every tier).
// Clicking a mark turns it on (every tier) or off. Each keystroke saves.
import { ref, watch } from "vue";
import { GRADES, type Grade, type RuleRanges, type TierRange } from "../item/item-rules";
import { t } from "../i18n";

const props = defineProps<{ ranges?: RuleRanges; tiers: number }>();
const emit = defineEmits<{ change: [ranges: RuleRanges] }>();

const ICONS: Record<Grade, string> = { low: "⛔", fair: "⚠", good: "★" };
const TITLES: Record<Grade, string> = {
  low: "Red: tiers too low for this build",
  fair: "Orange: fair tiers",
  good: "Green: the tiers you want",
};

/** Our own copy, changed at once: a click right after typing builds on it, not on the saved rule. */
const current = ref<RuleRanges>({});
/** The boxes' text, as typed (a single tier shows in "from" only). */
const texts = ref<Record<Grade, [string, string]>>({ low: ["", ""], fair: ["", ""], good: ["", ""] });
const root = ref<HTMLElement>();
function load(r: RuleRanges | undefined) {
  current.value = { ...r };
  for (const g of GRADES) {
    const range = r?.[g];
    texts.value[g] = range && range.length === 2 ? [String(range[0]), range[0] === range[1] ? "" : String(range[1])] : ["", ""];
  }
}
load(props.ranges);
// The saved rule came back (or another one is shown): reload, unless the user is typing here.
watch(
  () => props.ranges,
  (r) => {
    if (!root.value?.contains(document.activeElement)) load(r);
  },
);

function set(g: Grade, range: TierRange | null) {
  current.value = { ...current.value, [g]: range };
  emit("change", current.value);
}
function toggle(g: Grade) {
  texts.value[g] = ["", ""];
  set(g, current.value[g] ? null : []);
}
/** A box typed in (turns the mark on): one box = that tier alone, none = every tier. */
function edit(g: Grade, side: 0 | 1, value: string) {
  texts.value[g][side] = value;
  const [from, to] = texts.value[g].map((v) => Number(v.trim()) || 0);
  if (from && to) set(g, [from, to]);
  else if (from || to) set(g, [from || to, from || to]);
  else set(g, []);
}
</script>

<template>
  <span ref="root" class="tier-marks">
    <span v-for="g in GRADES" :key="g" class="mark" :class="[g, { on: current[g] }]">
      <button type="button" :title="t(TITLES[g])" @click.stop="toggle(g)">{{ ICONS[g] }}</button>
      <input type="text" inputmode="numeric" :value="texts[g][0]" :placeholder="current[g] ? t('all') : 'T'" :title="t('From tier')" @input="edit(g, 0, ($event.target as HTMLInputElement).value)" />
      <input type="text" inputmode="numeric" :value="texts[g][1]" :placeholder="current[g] ? t('all') : 'T'" :title="t('To tier')" @input="edit(g, 1, ($event.target as HTMLInputElement).value)" />
    </span>
  </span>
</template>

<style scoped>
.tier-marks { display: inline-flex; gap: 0.5rem; flex: none; }
.mark { display: inline-flex; align-items: center; gap: 0.1rem; }
.mark button {
  background: #1e1a15; border: 1px solid #3a342a; border-radius: 3px; padding: 0 0.25rem; cursor: pointer; font: inherit; line-height: 1.3;
}
.mark:not(.on) button { opacity: 0.35; filter: grayscale(1); }
.mark:not(.on) button:hover { opacity: 0.8; filter: none; }
.mark.low.on button { color: #ff6b6b; border-color: #c0303a; background: rgba(170, 20, 30, 0.3); }
.mark.fair.on button { color: #f0a65a; border-color: #a8692c; }
.mark.good.on button { color: #8fd6a8; border-color: #3f7d58; }
.mark input {
  width: 1.9em; text-align: center; padding: 0 0.1rem; background: #14110e; color: #e8e2d0;
  border: 1px solid #3a342a; border-radius: 3px; font: inherit; font-size: 0.9em;
}
.mark:not(.on) input { opacity: 0.5; }
.mark.low.on input { border-color: #7a2a30; }
.mark.fair.on input { border-color: #6e4a26; }
.mark.good.on input { border-color: #2f5a40; }
.mark input::placeholder { color: #4a4337; }
</style>
