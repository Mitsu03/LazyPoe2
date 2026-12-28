// Builds src/data/local/<language>.json: what a game client in that language shows, in its own words.
// One entry in LANGUAGES per language: nothing below is written for one language only.
//
// Sources, by order of trust:
// 1. the game files (RePoE's export, by id): names of bases, currency and gems, modifiers, plural forms;
// 2. the official trade site in that language (public lists, by stat id): stats, uniques, passives and
//    the names a patch has just added;
// 3. Exiled Exchange 2 (MIT, pinned commit): a cross-check, and the names the two others don't pair.
// A file of its own, never src/data/mod-data.json: installed apps download that one (it must stay under the
// browser storage's limit), and the other languages' data can't change.
//
//   node scripts/build-language-data.mjs ru|ko|zh-Hant [folder keeping the downloaded files]
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { alignNames, allNames, itemNames, numberedPairs, pairKeys, pluralPairs, plain, statKey, template } from "./language-pairs.mjs";
import { GGG_USER_AGENT } from "./user-agent.mjs";

const LANGUAGES = {
  ru: { folder: "Russian", site: "ru.pathofexile.com", ee2: "ru", allocates: /^Активирует /, local: / \(На предмете\)$/i,
    // Class names real copies show beside today's ("Сапоги").
    classes: { Обувь: "Boots" } },
  // Kakao Games runs the Korean site: there is no kr.pathofexile.com, and poe.game.daum.net is gone.
  ko: { folder: "Korean", site: "poe.kakaogames.com", ee2: "ko", allocates: /^할당 /, local: /\(특정\)$/, remark: /\s*\([^()#\d]+\)$/,
    // "Recently" is "within the last 4 seconds", "an additional" is "1 additional" (see numberedPairs).
    ownNumbers: { up: /증가|증폭/, down: /감소|감폭/ } },
  // Hotcool runs the Taiwanese site with GGG (both named on it). Simplified Chinese has no source: docs/chinese-game-data.md.
  "zh-Hant": { folder: "Traditional Chinese", site: "pathofexile.tw", ee2: "cmn-Hant", allocates: /^配置 ?/, local: / ?[(（](?:部分|區域)[)）]$/, remark: /\s*[(（][^()（）#\d]+[)）]$/,
    ownNumbers: { up: /增加|更多|提高/, down: /減少|更少|降低/ } },
};
const EE2_COMMIT = "153d8ecf23a97d9e053d5af62962456b66f603e9";
const REPOE = "https://repoe-fork.github.io/poe2/";
const ALLOCATES = "enchant.stat_2954116742|";
/** RePoE's files of stat texts whose lines a copied item can show. */
const STAT_FILES = ["stat_descriptions", "map_stat_descriptions", "endgame_map_stat_descriptions", "tablet_stat_descriptions", "sanctum_relic_stat_descriptions"];

const code = process.argv[2];
const language = LANGUAGES[code];
if (!language) throw new Error(`Usage: node scripts/build-language-data.mjs <${Object.keys(LANGUAGES).join("|")}> [folder]`);
const folder = process.argv[3];
if (folder) await mkdir(folder, { recursive: true });

/** One request per file; a refusal stops the build, nothing is retried or worked around. */
async function read(name, url) {
  const file = folder && `${folder}/${name}`;
  if (file && (await access(file).then(() => true, () => false))) return readFile(file, "utf8");
  const res = await fetch(url, { headers: { "User-Agent": GGG_USER_AGENT }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const text = await res.text();
  if (file) await writeFile(file, text);
  return text;
}
const json = async (name, url) => JSON.parse(await read(name, url));
const repoe = async (file) => [
  await json(`repoe_en_${file.replace("/", "_")}.json`, `${REPOE}${file}.min.json`),
  await json(`repoe_${code}_${file.replace("/", "_")}.json`, `${REPOE}${encodeURIComponent(language.folder)}/${file}.min.json`),
];
const trade = async (list) => [
  (await json(`trade_www_${list}.json`, `https://www.pathofexile.com/api/trade2/data/${list}`)).result,
  (await json(`trade_${code}_${list}.json`, `https://${language.site}/api/trade2/data/${list}`)).result,
];
const ee2 = async (file) =>
  (await read(`ee2_${code}_${file}`, `https://raw.githubusercontent.com/Kvan7/Exiled-Exchange-2/${EE2_COMMIT}/renderer/public/data/${language.ee2}/${file}`))
    .split("\n").filter(Boolean).map((line) => JSON.parse(line));

const data = JSON.parse(await readFile(new URL("../src/data/mod-data.json", import.meta.url), "utf8"));
const version = (await read("repoe_version.txt", `${REPOE}version.txt`)).trim();
const [enItems, localItems] = await repoe("base_items");
const [enClasses, localClasses] = await repoe("item_classes");
const [enMods, localMods] = await repoe("mods");
const [enTrade, localTrade] = await trade("items");
const [enStats, localStats] = await trade("stats");
const [enStatic, localStatic] = await trade("static");
const other = await ee2("items.ndjson");

// --- Names ------------------------------------------------------------------------------------
const files = itemNames(enItems, localItems);
const second = new Map(other.filter((x) => x.namespace !== "UNIQUE" && x.refName && x.name).map((x) => [x.refName, x.name]));
const secondUniques = new Map(other.filter((x) => x.namespace === "UNIQUE" && x.refName && x.name).map((x) => [x.refName, x.name]));
const types = new Map(), uniques = new Map();
const checks = { siteNames: 0, siteMissing: [], ee2Same: 0, ee2Different: [] };
for (const group of enTrade) {
  // The two lists have the same entries, not always at the same place: paired between the names known.
  const local = localTrade.find((g) => g.id === group.id)?.entries ?? [];
  const bases = [group.entries, local].map((list) => list.filter((e) => !e.name).map((e) => e.type));
  for (const [en, name] of alignNames(bases[0], bases[1], (n) => files.get(n) ?? second.get(n))) types.set(en, name);
  // A unique can be listed several times (foil, variants).
  const named = [group.entries, local].map((list) => [...new Set(list.filter((e) => e.name).map((e) => e.name))]);
  for (const [en, name] of alignNames(named[0], named[1], (n) => secondUniques.get(n))) uniques.set(en, name);
  const shown = new Set(bases[1]);
  for (const en of bases[0]) if (files.has(en)) shown.has(files.get(en)) ? checks.siteNames++ : checks.siteMissing.push(en);
}
for (const group of enStatic) {
  const local = new Map((localStatic.find((g) => g.id === group.id)?.entries ?? []).map((e) => [e.id, e.text]));
  for (const e of group.entries) if (e.text && local.get(e.id)) types.set(e.text, types.get(e.text) ?? local.get(e.id));
}
const wanted = new Set([...Object.keys(data.bases), ...Object.keys(data.exchange), ...Object.keys(data.omens), ...data.essences.map((e) => e.name), ...enTrade.flatMap((g) => g.entries.filter((e) => !e.name).map((e) => e.type))]);
const names = {};
for (const en of [...wanted].sort()) {
  // A name the site doesn't list any more was changed by a patch newer than the exported files.
  const name = checks.siteMissing.includes(en) && types.has(en) ? types.get(en) : files.get(en) ?? types.get(en) ?? second.get(en);
  if (!name || name === en) continue;
  names[en] = name.trim(); // a few have a space left at the end
  if (second.has(en) && files.has(en)) second.get(en) === files.get(en) ? checks.ee2Same++ : checks.ee2Different.push(en);
}
// Every name of a base: some have two in a language (a unique's own version), or an older one.
const basesOf = new Map(Object.keys(data.bases).map((en) => [en, new Set([names[en], ...allNames(enItems, localItems, en)].map((n) => n?.trim()).filter((n) => n && n !== en))]));
const bases = {}, sameName = {};
for (const [en, all] of basesOf) {
  if (/^\[(?:DNT|UNUSED)/.test(en)) continue; // developers' leftovers
  for (const name of all) {
    if (bases[name]) (sameName[name] ??= [bases[name]]).push(en);
    else bases[name] = en;
  }
}
// Gems and runes with the same name: src/item/french.ts tells apart those it can (GEM_KINDS), and guesses none.
const byName = Map.groupBy(Object.keys(names).filter((en) => !data.bases[en]), (en) => names[en]);
const sharedNames = Object.fromEntries([...byName].filter(([, all]) => all.length > 1));
const classes = Object.fromEntries(Object.keys(enClasses).filter((id) => enClasses[id].name && localClasses[id]?.name).map((id) => [localClasses[id].name, enClasses[id].name]).reverse().concat(Object.entries(language.classes ?? {})));

// --- Stats ------------------------------------------------------------------------------------
const newPairs = () => (language.ownNumbers ? numberedPairs(language.ownNumbers) : pairKeys());
const pairs = newPairs();
// The trade site's texts first: its English keys are the ones the search uses.
const enText = new Map(enStats.flatMap((g) => g.entries.map((e) => [e.id, e.text])));
const passives = {};
/** The site's own totals ("+# total to Strength"): never on an item, only shown in a search. */
const pseudo = {};
for (const group of localStats)
  for (const e of group.entries) {
    const en = enText.get(e.id);
    if (e.id.startsWith(ALLOCATES)) passives[e.id.slice(ALLOCATES.length)] = e.text.replace(language.allocates, "");
    if (en && group.id === "pseudo") pseudo[en] = e.text;
    if (!en || group.id === "pseudo" || e.id.startsWith(ALLOCATES)) continue;
    const [from, to] = [e.text.replace(language.local, ""), en.replace(/ \(Local\)$/i, "")];
    // The site adds remarks of its own ("(Tablet)", "(Jewel)") the copied text doesn't have; a few are the game's.
    const remark = / \([^()#\d]+\)$/;
    pairs.add(from.replace(language.remark ?? remark, ""), to.replace(remark, ""));
    pairs.add(from, to);
  }
const usedMods = [...data.mods, ...data.corruptions, ...data.desecrated, ...(data.bloodforged ?? [])];
const wantedKeys = new Set([...pairs.english(), ...Object.keys(data.trade)]);
for (const mod of usedMods) for (const line of mod.text.split("\n")) wantedKeys.add(statKey(line));
for (const essence of data.essences) for (const target of essence.targets) for (const line of target.text.split("\n")) wantedKeys.add(statKey(line));
const opposite = (key) => key.replace(/\bincreased\b/, "reduced").replace(/\bmore\b/, "less").replace(/\bfaster\b/, "slower");
for (const key of [...wantedKeys]) wantedKeys.add(opposite(key));
// The modifiers as the game writes them, line by line.
const untranslated = [];
for (const [id, mod] of Object.entries(enMods)) {
  const [en, local] = [mod.text, localMods[id]?.text].map((text) => plain(text ?? "").split("\n"));
  if (en.length !== local.length) {
    // Cut elsewhere: only the whole text can be paired.
    if (local.join("") && wantedKeys.has(statKey(en[0]))) pairs.add(local.join(" "), en.join(" "));
    continue;
  }
  en.forEach((line, i) => wantedKeys.has(statKey(line)) && (pairs.add(local[i], line, true) || (local[i] === line && untranslated.push(line))));
}
for (const file of STAT_FILES) {
  const [en, local] = await repoe(`stat_translations/${file}`);
  for (const [text, english, order, raw] of pluralPairs(en, local, language.folder)) if (wantedKeys.has(statKey(english))) pairs.add(text, english, false, order ?? null, raw);
}
const { toEnglish, others, order, forms, toLocal, conflicts, refused } = pairs.result();
// What an instilled passive gives: only ever shown, so kept out of the texts an item is read with.
const effects = new Set(JSON.parse(await readFile(new URL("../src/data/instilling.json", import.meta.url), "utf8")).passives.flatMap(([, , effect]) => effect.split("\n")).map(statKey).filter((key) => !toLocal[key]));
const shown = newPairs();
for (const file of ["passive_skill_stat_descriptions", ...STAT_FILES]) {
  const [en, local] = await repoe(`stat_translations/${file}`);
  for (const [text, english, places, raw] of pluralPairs(en, local, language.folder)) if (effects.has(statKey(english))) shown.add(text, english, false, places ?? null, raw);
}
const passiveTexts = shown.result();
Object.assign(toLocal, passiveTexts.toLocal);
for (const [key, places] of Object.entries(passiveTexts.order)) order[key] ??= places;

const result = {
  language: code,
  sources: {
    trade: `https://${language.site}/api/trade2/data/`,
    gameFiles: `${REPOE}${encodeURIComponent(language.folder)}/`,
    gameVersion: version,
    crossCheck: `https://github.com/Kvan7/Exiled-Exchange-2/tree/${EE2_COMMIT}/renderer/public/data/${language.ee2}`,
    builtAt: new Date().toISOString().slice(0, 10),
  },
  bases, sameName, names,
  uniques: Object.fromEntries([...uniques].filter(([en, name]) => en !== name).map(([en, name]) => [name, en])),
  classes, passives, pseudo, toEnglish, others, order, ...(forms ? { forms, shownForms: Object.fromEntries(Object.entries(passiveTexts.forms).filter(([key]) => !forms[key])) } : {}), toFrench: toLocal,
};
if (Object.keys(bases).length < 1500 || Object.keys(toEnglish).length < 2500 || Object.keys(passives).length < 500) throw new Error("The data looks incomplete");
const output = new URL(`../src/data/local/${code}.json`, import.meta.url);
await mkdir(new URL(".", output), { recursive: true });
await writeFile(output, JSON.stringify(result, null, 0).replace(/("[a-zA-Z]+":\{)/g, "\n$1") + "\n");

// --- What to report ------------------------------------------------------------------------------
const count = (o) => Object.keys(o).length;
const known = (text) => text.split("\n").every((line) => toLocal[statKey(line)]);
const missingBases = Object.keys(data.bases).filter((n) => !names[n]);
const lines = [...new Set(usedMods.filter((m) => !known(m.text)).flatMap((m) => m.text.split("\n").filter((l) => !toLocal[statKey(l)]).map(statKey)))];
console.log(JSON.stringify({
  bases: `${count(data.bases) - missingBases.length}/${count(data.bases)}`, missingBases, sameName, sharedNames,
  names: count(names), exchange: `${Object.keys(data.exchange).filter((n) => names[n]).length}/${count(data.exchange)}`, exchangeMissing: Object.keys(data.exchange).filter((n) => !names[n]),
  uniques: `${uniques.size}/${new Set(enTrade.flatMap((g) => g.entries.filter((e) => e.name).map((e) => e.name))).size}`,
  uniquesMissing: [...new Set(enTrade.flatMap((g) => g.entries.filter((e) => e.name).map((e) => e.name)))].filter((n) => !uniques.has(n)),
  passives: count(passives), passiveLinesMissing: [...effects].filter((key) => !toLocal[key]), stats: count(toEnglish), ambiguous: count(others), reordered: count(order), localTexts: count(toLocal),
  mods: `${usedMods.filter((m) => known(m.text)).length}/${usedMods.length}`, modLinesMissing: lines,
  checks: { ...checks, siteMissing: checks.siteMissing.slice(0, 30), siteMissingCount: checks.siteMissing.length, ee2Different: checks.ee2Different.slice(0, 30), ee2DifferentCount: checks.ee2Different.length },
  ...(forms ? { forms: count(forms), conflicts, refused } : {}),
  untranslated: [...new Set(untranslated.map(statKey))],
}, null, 1));
console.log(fileURLToPath(output));
