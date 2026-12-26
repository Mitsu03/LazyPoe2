<script setup lang="ts">
// Two items side by side: the saved gear in the item view, a trade listing against the copied item
// in the price check. Always the first item minus the second.
import { computed } from "vue";
import { t } from "../i18n";
import { groupEffects, type CompareRow, type EffectChange } from "../item/compare-effects";

const props = defineProps<{
  here: string;
  mine: string;
  /** Both gear scores, when the score is on. */
  scores?: { here: number; mine: number };
  rows: CompareRow[];
  effects: EffectChange[];
}>();
const groups = computed(() => groupEffects(props.effects));
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `${n}` : "=");
</script>

<template>
  <div class="compare">
    <p class="compare-head">
      <span>{{ here }}</span>
      <span>{{ mine }}</span>
    </p>
    <p v-if="scores" class="compare-row score-row">
      <span class="label">{{ t("Gear score") }}</span>
      <b>{{ scores.here }}</b><b>{{ scores.mine }}</b>
      <span class="diff" :class="{ up: scores.here > scores.mine, down: scores.here < scores.mine }">{{ signed(Math.round((scores.here - scores.mine) * 10) / 10) }}</span>
    </p>
    <p v-for="r in rows" :key="r.id" class="compare-row" :class="{ part: r.part }">
      <span class="label">{{ t(r.label) }}</span>
      <span>{{ r.here }}</span><span>{{ r.mine }}</span>
      <span class="diff" :class="{ up: r.diff > 0, down: r.diff < 0 }">{{ signed(r.diff) }}</span>
    </p>
    <section v-for="group in groups" :key="group.kind" class="effect-group" :class="group.kind">
      <h4>{{ t(group.title) }}</h4>
      <p v-for="(r, i) in group.rows" :key="i" class="effect-line">
        <span>{{ group.kind === 'added' ? '+ ' : group.kind === 'removed' ? '− ' : '' }}{{ r.line }}</span>
        <span v-if="r.kind === 'changed'" class="effect-change"> — {{ r.diff }} {{ t("(was {value})", { value: r.mine }) }}</span>
      </p>
    </section>
    <slot />
  </div>
</template>

<style scoped>
.compare { font-size: calc(var(--u) * 0.93); }
.compare p { margin: 0; }
.compare-head, .compare-row { display: grid; grid-template-columns: 1fr 4.5em 4.5em 4em; gap: 0.4em; align-items: baseline; padding: 0.08em 0; }
.compare-head { grid-template-columns: 1fr 1fr; font-weight: 700; }
.compare-row + .compare-row { border-top: 1px solid var(--line); }
.compare-row span:not(.label), .compare-row b { text-align: right; overflow-wrap: anywhere; }
.compare-row.part { font-size: 0.93em; }
.compare-row.part .label { margin-left: 0.4em; padding-left: 0.8em; border-left: 2px solid var(--line2); }
.compare .label { overflow-wrap: anywhere; color: var(--text2); }
.compare .diff { color: var(--muted); font-weight: 700; }
.compare .diff.up, .effect-group.added { color: var(--good); }
.compare .diff.down, .effect-group.removed { color: var(--bad); }
.effect-group { margin-top: 0.4em; border-top: 1px solid var(--line); padding-top: 0.3em; }
.effect-group h4 { margin: 0; color: inherit; font-size: 1em; }
.effect-group.changed { color: var(--text2); }
.compare .effect-line { white-space: pre-line; overflow-wrap: break-word; margin: 0.2em 0; }
.effect-change { color: var(--accent); }
.compare :slotted(.manual) { margin: 0.2em 0 0; color: var(--muted); font-size: calc(var(--u) * 0.8); line-height: 1.25; }
</style>
