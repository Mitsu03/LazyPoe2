<script setup lang="ts">
// The item check's three marks on a modifier, as in the map check (⛔ low, ⚠ fair, ★ good), each
// with its tier range: "from" and "to" boxes (one filled = that tier only, none = every tier).
// Clicking a mark turns it on (every tier) or off.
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

function set(g: Grade, range: TierRange | null) {
  emit("change", { ...props.ranges, [g]: range });
}
/** On: every tier of that colour, until a tier is typed in its boxes. */
const toggle = (g: Grade) => set(g, props.ranges?.[g] ? null : []);
/** A box changed (turns the mark on): one box filled = that tier alone, none = every tier. */
function edit(g: Grade, side: 0 | 1, value: string) {
  const n = Number(value);
  const now = props.ranges?.[g];
  const other = now && now.length === 2 ? now[1 - side] : undefined;
  if (!value.trim() || !n) {
    if (now) set(g, now.length === 2 && now[0] !== now[1] && other ? [other, other] : []);
    return;
  }
  set(g, side === 0 ? [n, other ?? n] : [other ?? n, n]);
}
const box = (g: Grade, side: 0 | 1) => {
  const r = props.ranges?.[g];
  return r && r.length === 2 ? String(r[side]) : "";
};
</script>

<template>
  <span class="tier-marks">
    <span v-for="g in GRADES" :key="g" class="mark" :class="[g, { on: ranges?.[g] }]">
      <button type="button" :title="t(TITLES[g])" @click.stop="toggle(g)">{{ ICONS[g] }}</button>
      <input type="text" inputmode="numeric" :value="box(g, 0)" :placeholder="ranges?.[g] ? t('all') : 'T'" :title="t('From tier')" @change="edit(g, 0, ($event.target as HTMLInputElement).value)" />
      <input type="text" inputmode="numeric" :value="box(g, 1)" :placeholder="ranges?.[g] ? t('all') : 'T'" :title="t('To tier')" @change="edit(g, 1, ($event.target as HTMLInputElement).value)" />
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
