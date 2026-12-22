<script setup lang="ts">
// Advanced Crafting, "Method 1" (experimental): the item wanted, then the next thing to do for it.
// It only advises: the steps are opened and added in Advanced Crafting, as any other.
import { computed, ref, watch } from "vue";
import AppIcon from "./AppIcon.vue";
import { modData } from "../mod-data";
import { gameName, itemModText, t } from "../i18n";
import { formatChance } from "../item/chances";
import { iconByName } from "../item/currency";
import { planMethod, type PlanAction } from "../item/craft-method";
import {
  GOAL_SLOTS, goalChoices, goalOf, goalProblems, goalWarnings, keepGoal, methodBlocked, SLOT_LABELS, tierInReach, wantedFamily,
  type GoalSlot, type MethodGoal, type Said,
} from "../item/craft-method-goal";
import type { ParsedItem } from "../item/parser";
import type { AffixKind, ModFamily } from "../item/possible-mods";

const props = defineProps<{
  /** The item as the steps leave it. */
  item: ParsedItem;
  /** The item shown, before any step: the goal is kept with it. */
  source: ParsedItem;
  priced?: boolean;
  /** What several materials cost together, "" when a price is missing. */
  costOf: (materials: { name: string; count: number }[]) => string;
}>();
const emit = defineEmits<{ open: [action: PlanAction]; layout: [] }>();

const kept = goalOf(props.source, modData);
const shown = ref(!!kept);
const goal = ref<MethodGoal | null>(kept?.goal ?? null);
const carried = ref(!!kept?.carried);
const draft = ref<MethodGoal>({ ...kept?.goal });
const editing = ref(!kept);
if (kept) keepGoal(props.source, kept.goal, modData);
watch(() => props.source, (source) => {
  const next = goalOf(source, modData);
  shown.value = !!next;
  goal.value = next?.goal ?? null;
  carried.value = !!next?.carried;
  draft.value = { ...next?.goal };
  editing.value = !next;
  if (next) keepGoal(source, next.goal, modData);
});

const blocked = computed(() => methodBlocked(props.item, modData));
const choices = computed(() => (shown.value ? goalChoices(props.item, modData) : undefined));
const textOf = (family: ModFamily, tier = 1) => itemModText((family.allTiers.find((x) => x.tier === tier) ?? family.allTiers[0]!).text, props.item.language).split("\n").join(" / ");
/** The lists of a slot: FINAL MOD also has the modifiers only a bone gives. */
const lists = computed(() => {
  if (!choices.value || !editing.value) return undefined;
  const { usual, final } = choices.value;
  const rows = (families: ModFamily[]) =>
    families.map((f) => ({ key: `${f.kind}:${f.type}`, text: textOf(f), off: !f.allTiers.some((x) => tierInReach(f, x, props.item)) })).sort((a, b) => a.text.localeCompare(b.text));
  const common = [{ title: "Prefixes", rows: rows(usual.prefixes) }, { title: "Suffixes", rows: rows(usual.suffixes) }];
  const only = (families: ModFamily[]) => rows(families.filter((f) => f.abyssal));
  return {
    usual: common,
    final: [...common, { title: "Desecrated-only prefixes", rows: only(final.prefixes) }, { title: "Desecrated-only suffixes", rows: only(final.suffixes) }].filter((g) => g.rows.length),
  };
});
const familyOf = (slot: GoalSlot, of: MethodGoal | null) => (of?.[slot] && choices.value ? wantedFamily(of[slot]!, choices.value) : undefined);
const valueOf = (event: Event) => (event.target as HTMLSelectElement).value;
function choose(slot: GoalSlot, key: string) {
  const { [slot]: _, ...rest } = draft.value;
  const [kind, type] = key.split(":") as [AffixKind, string];
  const family = key && choices.value ? wantedFamily({ kind, type }, choices.value) : undefined;
  // Its best tier on this item, to start with.
  const best = family?.allTiers.find((x) => tierInReach(family, x, props.item));
  draft.value = family ? { ...rest, [slot]: { kind, type, tier: best?.tier ?? 1 } } : rest;
}
const accept = (slot: GoalSlot, tier: number) => { draft.value = { ...draft.value, [slot]: { ...draft.value[slot]!, tier } }; };
const tiersOf = (slot: GoalSlot) => {
  const family = familyOf(slot, draft.value);
  return family?.allTiers.map((x) => ({ ...x, off: !tierInReach(family, x, props.item) })) ?? [];
};
const problems = computed(() => (editing.value && shown.value ? goalProblems(draft.value, props.item, modData) : []));
const warnings = computed(() => (shown.value ? goalWarnings(editing.value ? draft.value : goal.value ?? {}, props.item, modData) : []));

function start() {
  if (problems.value.length) return;
  goal.value = { ...draft.value };
  carried.value = false;
  editing.value = false;
  keepGoal(props.source, goal.value, modData);
}
function change() {
  draft.value = { ...goal.value };
  editing.value = true;
}
function forget() {
  goal.value = null;
  draft.value = {};
  carried.value = false;
  editing.value = true;
  keepGoal(props.source, undefined, modData);
}

const plan = computed(() => (shown.value && goal.value && !editing.value ? planMethod(props.item, goal.value, modData) : undefined));
const wanted = computed(() =>
  GOAL_SLOTS.flatMap((slot) => {
    const family = familyOf(slot, goal.value);
    return family ? [{ slot, text: textOf(family, goal.value![slot]!.tier), tier: goal.value![slot]!.tier, got: plan.value?.got[slot] !== undefined, fractured: plan.value?.got[slot] !== undefined && !!props.item.mods[plan.value.got[slot]!]?.qualifier?.includes("Fractured") }] : [];
  }),
);
const tell = (s: Said) => t(s.text, s.vars);
const nameOf = (a: PlanAction) => [a.method, ...a.omens].map(gameName).join(" + ");
const icon = (name: string) => (modData.icons[name] ? iconByName(name) : undefined);
const cost = (a: PlanAction) => (props.priced ? props.costOf([a.method, ...a.omens].map((name) => ({ name, count: 1 }))) || t("price unknown") : "");
const riskOf = (a: PlanAction) =>
  a.risk && (a.risk.chance === undefined
    ? t("Risk: it can remove {slots}, among {n} modifiers.", { slots: a.risk.slots.map((s) => SLOT_LABELS[s]).join(", "), n: a.risk.of })
    : t("Risk: it can remove {slots}, among {n} modifiers: {chance} to lose one of them.", { slots: a.risk.slots.map((s) => SLOT_LABELS[s]).join(", "), n: a.risk.of, chance: formatChance(a.risk.chance) }));

watch([shown, editing, draft, plan], () => emit("layout"), { flush: "post" });
</script>

<template>
  <div class="guide">
    <button type="button" class="toggle" :aria-expanded="shown" @click="shown = !shown">
      <AppIcon :name="shown ? 'chevron-down' : 'chevron-right'" /> <strong>{{ t("Method 1") }}</strong> <span class="tag">{{ t("Experimental") }}</span>
      <span class="hint">{{ t("Choose the item you want: LazyPoe2 says what to do next, step by step.") }}</span>
    </button>
    <div v-if="shown" class="body">
      <p v-if="blocked && editing" class="warn">{{ tell(blocked) }}</p>
      <!-- The item wanted. -->
      <template v-else-if="editing">
        <p class="hint">{{ t("Pick each modifier and the worst tier you accept. BIG MOD 1 is the one that will be Fractured: take the hardest to get. NICE MODS and FINAL MOD are optional.") }}</p>
        <div v-for="slot in GOAL_SLOTS" :key="slot" class="slot">
          <span class="name">{{ SLOT_LABELS[slot] }}</span>
          <select class="family" :aria-label="SLOT_LABELS[slot]" :value="draft[slot] ? `${draft[slot]!.kind}:${draft[slot]!.type}` : ''" @change="choose(slot, valueOf($event))">
            <option value="">{{ slot === "big1" || slot === "big2" ? t("Choose a modifier…") : t("None") }}</option>
            <optgroup v-for="g in slot === 'final' ? lists?.final : lists?.usual" :key="g.title" :label="t(g.title)">
              <option v-for="r in g.rows" :key="r.key" :value="r.key" :disabled="r.off">{{ r.text }}</option>
            </optgroup>
          </select>
          <select v-if="draft[slot]" class="worst" :aria-label="t('Worst tier accepted: {slot}', { slot: SLOT_LABELS[slot] })" :value="String(draft[slot]!.tier)" @change="accept(slot, Number(valueOf($event)))">
            <option v-for="x in tiersOf(slot)" :key="x.tier" :value="String(x.tier)" :disabled="x.off">{{ x.tier === 1 ? t("T1 only (level {level})", { level: x.level }) : t("T{tier} or better (level {level})", { tier: x.tier, level: x.level }) }}</option>
          </select>
        </div>
        <p v-for="(p, i) in problems" :key="`p${i}`" class="warn">{{ tell(p) }}</p>
        <p v-for="(w, i) in warnings" :key="`w${i}`" class="hint">{{ tell(w) }}</p>
        <p class="buttons">
          <button type="button" class="apply" :disabled="!!problems.length" @click="start">{{ t("Guide me") }}</button>
          <button v-if="goal" type="button" @click="editing = false">{{ t("Keep the current goal") }}</button>
        </p>
      </template>

      <template v-else-if="plan">
        <p v-if="carried" class="hint">{{ t("Goal kept from the last item of the same base and item level. The plan is read again from this copy.") }}</p>
        <ul class="wanted">
          <li v-for="w in wanted" :key="w.slot" :class="{ got: w.got }">
            <span class="mark" aria-hidden="true">{{ w.got ? "✓" : "–" }}</span>
            <span><strong>{{ SLOT_LABELS[w.slot] }}</strong> {{ w.text }} <span class="hint">{{ w.tier === 1 ? t("T1 only") : t("T{tier} or better", { tier: w.tier }) }} · {{ t(w.fractured ? "Fractured" : w.got ? "On the item" : "Missing") }}</span></span>
          </li>
        </ul>
        <p class="buttons">
          <button type="button" @click="change">{{ t("Change the goal") }}</button>
          <button type="button" @click="forget">{{ t("Forget it") }}</button>
        </p>

        <div class="now" :class="plan.state" role="status">
          <h4>{{ plan.state === "done" ? t("Goal reached") : plan.state === "restart" ? t("Start again with another base") : t("Step {n} of 12", { n: plan.step }) }}</h4>
          <p v-if="plan.before" class="before">
            <strong>{{ t("First, if you want: {name}", { name: nameOf(plan.before) }) }}</strong> <span class="price">{{ cost(plan.before) }}</span>
            <button type="button" class="small" @click="emit('open', plan.before)">{{ t("Open") }}</button><br />
            <span class="hint">{{ tell(plan.before.note!) }}</span>
          </p>
          <template v-if="plan.action">
            <p class="action">
              <template v-for="name in [plan.action.method, ...plan.action.omens]" :key="name"><img v-if="icon(name)" :src="icon(name)" alt="" /></template>
              <strong>{{ nameOf(plan.action) }}</strong> <span class="price">{{ cost(plan.action) }}</span>
              <button type="button" class="apply" @click="emit('open', plan.action)">{{ t("Open this step") }}</button>
            </p>
            <p v-if="plan.chance !== undefined">{{ t("Chance: {chance}", { chance: formatChance(plan.chance) }) }}</p>
            <p v-if="riskOf(plan.action)" class="bad">{{ riskOf(plan.action) }}</p>
            <p v-if="plan.action.unconfirmed" class="warn">{{ tell(plan.action.unconfirmed) }}</p>
          </template>
          <p v-for="(w, i) in plan.why" :key="i"><strong v-if="!i && plan.action">{{ t("Why:") }}</strong> {{ tell(w) }}</p>
          <p v-if="plan.expected"><strong>{{ t("What you want:") }}</strong> {{ tell(plan.expected) }}</p>
          <p v-if="plan.failed"><strong>{{ t("If not:") }}</strong> {{ tell(plan.failed) }}</p>
          <div v-if="plan.others.length" class="others">
            <p class="hint">{{ t("Or:") }}</p>
            <p v-for="(o, i) in plan.others" :key="i">
              <strong>{{ nameOf(o) }}</strong> <span class="price">{{ cost(o) }}</span> <button type="button" class="small" @click="emit('open', o)">{{ t("Open") }}</button>
              <template v-if="o.note"><br /><span class="hint">{{ tell(o.note) }}</span></template>
              <template v-if="riskOf(o)"><br /><span class="bad">{{ riskOf(o) }}</span></template>
              <template v-if="o.unconfirmed"><br /><span class="warn">{{ tell(o.unconfirmed) }}</span></template>
            </p>
          </div>
        </div>
        <p v-for="(w, i) in warnings" :key="`w${i}`" class="hint">{{ tell(w) }}</p>
        <p class="hint">{{ t("Do the step in the game, then add the result you got below, or copy the item again: the plan follows the item. It is advice, never a promise of the result.") }}</p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.guide { margin: 0.4rem 0; }
p { margin: 0.25rem 0; font-size: 0.85em; line-height: 1.35; }
h4 { margin: 0 0 0.2rem; font-size: 0.95em; color: #e8c477; }
ul { list-style: none; margin: 0.3rem 0; padding: 0; }
.hint { color: #a59d8a; font-size: 0.8em; }
p .hint, li .hint { font-size: 0.95em; }
.warn { color: #d8b36a; }
.bad { color: #ff8a7a; }
.price { color: #d8b36a; white-space: nowrap; }
button, select { background: #1e1a15; color: #c9c2ad; border: 1px solid #3a342a; border-radius: 4px; padding: 0.2rem 0.6rem; font: inherit; }
button { cursor: pointer; }
button:hover:not(:disabled) { border-color: #d8b36a; }
button:focus-visible, select:focus-visible { outline: 2px solid #d8b36a; outline-offset: 1px; }
.toggle { display: flex; flex-wrap: wrap; align-items: center; gap: 0 0.5em; width: 100%; text-align: left; color: #e8e2d0; font-size: 0.9em; }
.toggle .hint { font-size: 0.9em; }
.tag { padding: 0 0.35em; border: 1px solid #887448; border-radius: 3px; color: #e8c477; font-size: 0.8em; }
.body { border: 1px solid #3a342a; border-top: none; border-radius: 0 0 4px 4px; padding: 0.2rem 0.6rem 0.4rem; }
.slot { display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.5rem; margin-top: 0.3rem; font-size: 0.85em; }
.slot .name { flex: 0 0 7em; color: #e8c477; font-weight: 600; }
.slot .family { flex: 1 1 14em; min-width: 0; color: #e8e2d0; }
.slot .worst { flex: 0 1 auto; }
.buttons { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.apply { background: #1f3a2f; color: #2fd6a6; border-color: #2fd6a6; font-weight: 600; }
.apply:disabled { opacity: 0.5; cursor: default; }
.wanted li { display: flex; gap: 0.4em; padding: 0.05rem 0; font-size: 0.85em; line-height: 1.35; overflow-wrap: anywhere; }
.wanted .got, .wanted .got strong { color: #2fd6a6; }
.wanted strong { color: #e8c477; }
.mark { flex: none; width: 1em; text-align: center; font-weight: 700; }
.now { border-left: 3px solid #d8b36a; padding-left: 0.6rem; margin: 0.5rem 0; }
.now.done { border-color: #2fd6a6; }
.now.restart, .now.stuck { border-color: #ff8a7a; }
.now p > strong:first-child { color: #e8e2d0; }
.action { display: flex; flex-wrap: wrap; align-items: center; gap: 0.2em 0.45em; font-size: 0.95em; }
.action img { width: 1.6em; height: 1.6em; object-fit: contain; }
.small { padding: 0 0.45rem; font-size: 0.9em; }
.others { border-top: 1px solid #3a342a; margin-top: 0.4rem; }
</style>
