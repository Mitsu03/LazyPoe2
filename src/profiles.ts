// Build profiles (Options → Build profiles): used by the map check and the item check. Stored in
// the map check settings, where they were first added.

import { activeProfile, withProfile } from "./item/map-check";
import type { Ref } from "vue";
import { NO_RULES, type ItemRule, type ItemRules } from "./item/item-rules";
import { changesBetween, getSettings, saveSettings, type Changes, type MapCheck, type MapProfile, type MarkEdit, type ProfileEdit, type ProfileEdits, type Settings } from "./settings";

/** The active profile's item rules, or undefined when the item check is off. */
export function profileRules(settings: Settings | null | undefined): ItemRules | undefined {
  if (!settings?.mapCheck || settings.itemCheck?.enabled === false) return undefined;
  return activeProfile(settings.mapCheck).items ?? NO_RULES;
}

/** A number no profile has or had: two windows can add one. */
export const newProfileId = (check: MapCheck) => Math.max(Date.now(), ...check.profiles.map((p) => (p.id ?? 0) + 1));

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Without what is empty; undefined when nothing is left. */
function filled<T extends object>(edits: T): T | undefined {
  const kept = Object.entries(edits).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length));
  return kept.length ? (Object.fromEntries(kept) as T) : undefined;
}
const markEdit = (before: string[] = [], after: string[] = []): MarkEdit | undefined =>
  filled({ add: after.filter((k) => !before.includes(k)), remove: before.filter((k) => !after.includes(k)) });

function profileEdit(id: number, before: MapProfile, after: MapProfile): ProfileEdit | undefined {
  const [a, b] = [before.items ?? NO_RULES, after.items ?? NO_RULES];
  const isRule = (r: ItemRule) => (x: ItemRule) => x.type === r.type && x.itemClass === r.itemClass;
  const edit = filled({
    name: before.name === after.name ? undefined : after.name,
    brick: markEdit(before.brick, after.brick),
    danger: markEdit(before.danger, after.danger),
    wanted: markEdit(before.wanted, after.wanted),
    mode: a.mode === b.mode ? undefined : b.mode,
    rules: b.rules.filter((r) => !same(a.rules.find(isRule(r)), r)),
    removeRules: a.rules.filter((r) => !b.rules.some(isRule(r))).map((r): [string, string] => [r.type, r.itemClass]),
  });
  return edit && { id, ...edit };
}

/**
 * The changes that turn `before`, the map check settings as this window last read them, into `after`:
 * by profile, so that they leave alone what another window saved meanwhile (settings.rs merges them).
 */
export function mapCheckChanges(before: MapCheck, after: MapCheck): Changes<MapCheck> & { profileEdits?: ProfileEdits } {
  // Profiles without numbers never come from the app: the demo page's.
  if ([...before.profiles, ...after.profiles].some((p) => !p.id)) return changesBetween(before, after);
  const ids = (check: MapCheck) => check.profiles.map((p) => p.id!);
  const [old, now] = [ids(before), ids(after)];
  const kept = now.filter((id) => old.includes(id));
  const profile = (check: MapCheck, id: number) => check.profiles.find((p) => p.id === id)!;
  const active = activeProfile(after).id;
  const profileEdits = filled({
    edit: kept.flatMap((id) => profileEdit(id, profile(before, id), profile(after, id)) ?? []),
    add: after.profiles.filter((p) => !old.includes(p.id!)),
    remove: old.filter((id) => !now.includes(id)),
    order: same(kept, old.filter((id) => now.includes(id))) ? undefined : now,
    active: active === activeProfile(before).id ? undefined : active,
  });
  return { ...(before.enabled === after.enabled ? {} : { enabled: after.enabled }), ...(profileEdits ? { profileEdits } : {}) };
}

/** Shows the map check settings (the build profiles are in them) as changed, and saves the change. */
export async function editMapCheck(settings: Ref<Settings | null>, next: MapCheck): Promise<void> {
  if (!settings.value) return;
  const mapCheck = mapCheckChanges(settings.value.mapCheck, next);
  if (!Object.keys(mapCheck).length) return;
  settings.value = { ...settings.value, mapCheck: next };
  // One save at a time, in order: typing a tier saves at each keystroke.
  const run = queue.then(() => saveSettings({ mapCheck }));
  queue = run.catch(() => undefined);
  try {
    await run;
  } catch (e) {
    // Not saved: shown as it really is, the next change is made from there.
    settings.value = await getSettings();
    throw e;
  }
}
let queue: Promise<unknown> = Promise.resolve();

/** Saves the active profile's item rules. */
export function saveProfileRules(settings: Ref<Settings | null>, rules: ItemRules): Promise<void> {
  const check = settings.value?.mapCheck;
  return check ? editMapCheck(settings, withProfile(check, { ...activeProfile(check), items: rules })) : Promise.resolve();
}
