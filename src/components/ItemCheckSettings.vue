<script setup lang="ts">
// Item check: on/off, how rules apply (global, global with exceptions by item type, or by item
// type only), and every equipment modifier with its tier thresholds for the active build profile
// (the same rules as clicking a tier in the overlay).
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getSettings, saveSettings, type Settings } from "../settings";
import { modData } from "../mod-data";
import { frenchModText } from "../item/french";
import { activeProfile, withProfile } from "../item/map-check";
import { NO_RULES, ruleClasses, ruleFamilies, withRule, type ItemRules, type RuleMode } from "../item/item-rules";
import { language, t } from "../i18n";

const settings = ref<Settings | null>(null);
const search = ref("");
const onlyRuled = ref(false);
/** The item type whose rules are shown ("" = the global ones). */
const scope = ref("");

const check = computed(() => settings.value!.mapCheck);
const profile = computed(() => activeProfile(check.value));
const rules = computed<ItemRules>(() => profile.value.items ?? NO_RULES);
const classes = computed(() => ruleClasses(modData));
const families = computed(() => ruleFamilies(modData));
const shown = (text: string) => (language.value === "fr" ? frenchModText(text, modData.fr) : text);

const MODES: { id: RuleMode; label: string; help: string }[] = [
  { id: "global", label: "Global", help: "One rule per modifier, for every item." },
  { id: "exceptions", label: "Global, with exceptions by item type", help: "One rule per modifier, and other tiers for some item types (life on helmets…)." },
  { id: "perType", label: "By item type", help: "Separate rules for each item type: helmets, gloves, bows…" },
];

// The scope follows the mode: none in global mode, an item type in "by item type" mode.
watch(
  () => (settings.value ? rules.value.mode : undefined),
  (mode) => {
    if (!mode) return;
    if (mode === "global") scope.value = "";
    else if (mode === "perType" && !scope.value) scope.value = classes.value[0] ?? "";
  },
  { immediate: true },
);

const rows = computed(() => {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
  return families.value
    .filter((f) => !scope.value || f.classes.includes(scope.value))
    .map((f) => {
      const own = rules.value.rules.find((r) => r.type === f.type && r.itemClass === scope.value);
      // In exceptions mode, a type without its own rule follows the global one.
      const inherited = !own && scope.value && rules.value.mode === "exceptions" ? rules.value.rules.find((r) => r.type === f.type && r.itemClass === "") : undefined;
      return { ...f, label: shown(f.text), own, inherited };
    })
    .filter((f) => (!onlyRuled.value || f.own) && words.every((w) => f.label.toLowerCase().includes(w)));
});
const ruled = computed(() => rules.value.rules.filter((r) => r.itemClass === scope.value).length);

async function saveRules(next: ItemRules) {
  if (!settings.value) return;
  const fresh = { ...settings.value, mapCheck: withProfile(check.value, { ...profile.value, items: next }) };
  settings.value = fresh;
  await saveSettings(fresh);
}
async function saveEnabled(enabled: boolean) {
  if (!settings.value) return;
  const fresh = { ...settings.value, itemCheck: { ...settings.value.itemCheck, enabled } };
  settings.value = fresh;
  await saveSettings(fresh);
}
const setMode = (mode: RuleMode) => saveRules({ ...rules.value, mode });
const setRule = (type: string, green: number, orange: number) => saveRules(withRule(rules.value, type, scope.value, { green, orange }));
const removeRule = (type: string) => saveRules(withRule(rules.value, type, scope.value, null));
const pick = async (index: number) => {
  if (!settings.value) return;
  const fresh = { ...settings.value, mapCheck: { ...check.value, active: index } };
  settings.value = fresh;
  await saveSettings(fresh);
};
/** "Gloves, Helmets, Quivers…": where a modifier rolls, to tell same-text families apart. */
const classesShort = (list: string[]) => (list.length > 3 ? `${list.slice(0, 3).join(", ")}… (${list.length})` : list.join(", "));
const num = (e: Event) => Number((e.target as HTMLInputElement).value) || 1;

let unlisten: UnlistenFn | undefined;
onMounted(async () => {
  settings.value = await getSettings();
  unlisten = await listen<Settings>("settings-changed", ({ payload }) => (settings.value = payload));
});
onUnmounted(() => unlisten?.());
</script>

<template>
  <section v-if="settings" class="item-check">
    <h2>{{ t("Item check") }}</h2>
    <label class="check">
      <input type="checkbox" :checked="settings.itemCheck?.enabled !== false" @change="saveEnabled(settings.itemCheck?.enabled === false)" />
      <span>
        <span class="name">{{ t("Colour each modifier by its tier") }}</span>
        <span class="help">{{
          t("For the modifiers you set a rule on: tiers 1 to N in green, up to M in orange, beyond in red, with a summary at the top of the item. Click a modifier's tier in the overlay, or set it here.")
        }}</span>
      </span>
    </label>

    <template v-if="settings.itemCheck?.enabled !== false">
      <div class="row">
        <span class="label">{{ t("Profile") }}</span>
        <select :value="Math.min(check.active, check.profiles.length - 1)" @change="pick(Number(($event.target as HTMLSelectElement).value))">
          <option v-for="(p, i) in check.profiles" :key="i" :value="i">{{ p.name }}</option>
        </select>
        <span class="help inline">{{ t("Create, copy or rename profiles in Build profiles.") }}</span>
      </div>

      <div class="modes">
        <label v-for="m in MODES" :key="m.id" class="check">
          <input type="radio" name="rule-mode" :checked="rules.mode === m.id" @change="setMode(m.id)" />
          <span>
            <span class="name">{{ t(m.label) }}</span>
            <span class="help">{{ t(m.help) }}</span>
          </span>
        </label>
      </div>

      <div class="row">
        <template v-if="rules.mode !== 'global'">
          <span class="label">{{ t("Rules for") }}</span>
          <select v-model="scope">
            <option v-if="rules.mode === 'exceptions'" value="">{{ t("Every item (global rules)") }}</option>
            <option v-for="c in classes" :key="c" :value="c">{{ c }}</option>
          </select>
        </template>
        <input v-model="search" class="search" type="search" :placeholder="t('Search a modifier…')" />
        <label class="check small"><input v-model="onlyRuled" type="checkbox" /> {{ t("Only with a rule") }}</label>
        <span class="count">{{ t("{n} rules", { n: ruled }) }}</span>
      </div>
      <p v-if="rules.mode === 'exceptions' && scope" class="help">
        {{ t("Rules for {type} replace the global ones on that item type. Without one, the global rule applies (shown greyed).", { type: scope }) }}
      </p>

      <div class="list">
        <div v-for="r in rows" :key="r.type" class="mod" :class="{ ruled: r.own }">
          <span class="text" :title="`${t('{n} tiers at most', { n: r.tiers })}\n${r.classes.join(', ')}`"
            >{{ r.label }} <span class="kind">{{ t(r.kind === "prefix" ? "prefix" : "suffix") }}<template v-if="!scope"> · {{ classesShort(r.classes) }}</template></span></span
          >
          <template v-if="r.own">
            <label class="g-good">T1–T<input type="number" min="1" :max="r.tiers" :value="r.own.green" @change="setRule(r.type, num($event), r.own.orange)" /></label>
            <label class="g-fair">→T<input type="number" min="1" :max="r.tiers" :value="r.own.orange" @change="setRule(r.type, r.own.green, num($event))" /></label>
            <button :title="t('Remove')" @click="removeRule(r.type)">✕</button>
          </template>
          <template v-else>
            <span v-if="r.inherited" class="inherited">{{ t("global: T1–T{green} → T{orange}", { green: r.inherited.green, orange: r.inherited.orange }) }}</span>
            <button @click="setRule(r.type, r.inherited?.green ?? Math.min(2, r.tiers), r.inherited?.orange ?? Math.ceil(r.tiers / 2))">
              {{ r.inherited ? t("Own rule") : t("Set") }}
            </button>
          </template>
        </div>
        <p v-if="!rows.length" class="help">{{ t("No modifier matches.") }}</p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.item-check { margin-top: 1.2rem; }
h2 { font-size: 1.1rem; color: #d8b36a; margin: 0 0 0.4rem; }
.check { display: flex; align-items: flex-start; gap: 0.5rem; cursor: pointer; color: #c9c2ad; }
.check input { margin-top: 0.25rem; }
.check.small { align-items: center; }
.check.small input { margin-top: 0; }
.name { display: block; color: #e8e2d0; }
.help { display: block; color: #8a8170; font-size: 0.85em; max-width: 42rem; margin: 0.2rem 0 0.4rem; }
.help.inline { display: inline; margin: 0; }
.modes { display: flex; flex-direction: column; gap: 0.3rem; margin: 0.5rem 0; }
.row { display: flex; align-items: center; gap: 0.5rem; margin: 0.5rem 0 0.2rem; flex-wrap: wrap; }
.label { color: #e8e2d0; }
select, input.search {
  background: #1e1a15; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 4px; padding: 0.2rem 0.4rem; font: inherit;
}
input.search { width: 14rem; }
.count { color: #a59e8a; font-size: 0.9em; }
.list { max-width: 50rem; max-height: 28rem; overflow-y: auto; margin-top: 0.3rem; }
.mod { display: flex; align-items: center; gap: 0.5rem; padding: 0.1rem 0.3rem; border-radius: 3px; color: #b8b0e8; }
.mod.ruled { background: rgba(60, 140, 90, 0.08); }
.mod .text { flex: 1; }
.kind { color: #6b604c; font-size: 0.8em; }
.mod input { width: 2.8em; margin-left: 0.15rem; background: #14110e; color: #e8e2d0; border: 1px solid #3a342a; border-radius: 3px; font: inherit; }
.g-good { color: #8fd6a8; }
.g-fair { color: #f0a65a; }
.inherited { color: #6b604c; font-size: 0.85em; }
.mod button { padding: 0 0.5rem; }
</style>
