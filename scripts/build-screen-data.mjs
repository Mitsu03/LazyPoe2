// Builds src/data/local/screen.json and src/data/granted-skills-es.json: what a screen read needs to know the
// modifiers and names of a French or Spanish game, and the Spanish names of the skills items grant.
//
// Sources, as in build-language-data.mjs: the game files (RePoE's export, by modifier id), then the official
// trade site in that language (public lists, by stat id). A text only one of them knows is kept; nothing is
// guessed. Files of their own: mod-data.json is downloaded by installed apps and doesn't change.
//
//   node scripts/build-screen-data.mjs [folder keeping the downloaded files]
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { plain, statKey, valueOrder } from "./language-pairs.mjs";
import { GGG_USER_AGENT } from "./user-agent.mjs";

const LANGUAGES = {
  fr: { folder: "French", local: / \(Local\)$/i },
  es: { folder: "Spanish", local: / \(Local\)$/i },
};
const REPOE = "https://repoe-fork.github.io/poe2/";
const folder = process.argv[2];
if (folder) await mkdir(folder, { recursive: true });

/** One request per file; a refusal stops the build, nothing is retried or worked around. */
async function json(name, url) {
  const file = folder && `${folder}/${name}`;
  if (file && (await access(file).then(() => true, () => false))) return JSON.parse(await readFile(file, "utf8"));
  const res = await fetch(url, { headers: { "User-Agent": GGG_USER_AGENT }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const text = await res.text();
  if (file) await writeFile(file, text);
  return JSON.parse(text);
}
const repoe = (lang, file) => json(`repoe_${lang}_${file}.json`, `${REPOE}${lang === "en" ? "" : `${LANGUAGES[lang].folder}/`}${file}.min.json`);
const site = async (lang, list) => (await json(`trade_${lang}_${list}.json`, `https://${lang === "en" ? "www" : lang}.pathofexile.com/api/trade2/data/${list}`)).result;

const data = JSON.parse(await readFile(new URL("../src/data/mod-data.json", import.meta.url), "utf8"));
const lines = [...new Set([...data.mods, ...data.desecrated].flatMap((m) => m.text.split("\n")))];
const wanted = new Set(lines.map(statKey));
const enMods = await repoe("en", "mods");
const enItems = await repoe("en", "base_items");
const enSkills = await repoe("en", "skills");
const enStats = new Map((await site("en", "stats")).flatMap((g) => g.entries.map((e) => [e.id, e.text])));
const enStatic = await site("en", "static");
const version = data.version;

const result = { sources: { gameFiles: REPOE, trade: "https://{fr,es}.pathofexile.com/api/trade2/data/", builtAt: new Date().toISOString().slice(0, 10), modData: version } };
const report = {};
for (const lang of Object.keys(LANGUAGES)) {
  /** Local key → { english keys, order of the values }. */
  const texts = new Map();
  const add = (local, english) => {
    const [from, to] = [statKey(local), statKey(english)];
    if (!wanted.has(to) || !from || !/\p{L}/u.test(from)) return;
    if ((from.match(/#/g) ?? []).length !== (to.match(/#/g) ?? []).length) return void skipped.add(`${from} = ${to}`);
    const entry = texts.get(from) ?? texts.set(from, { english: new Set() }).get(from);
    entry.english.add(to);
    // One example is enough, when its values tell their places.
    entry.order ??= valueOrder(local, english);
  };
  const skipped = new Set();
  const localMods = await repoe(lang, "mods");
  for (const [id, mod] of Object.entries(enMods)) {
    const [en, local] = [mod.text, localMods[id]?.text].map((text) => plain(text ?? "").split("\n"));
    if (en.length === local.length) en.forEach((line, i) => add(local[i], line));
    else if (en.some((line) => wanted.has(statKey(line)))) skipped.add(`${local.join(" / ")} = ${en.join(" / ")}`);
  }
  const known = new Set([...texts.values()].flatMap((t) => [...t.english]));
  const fromSite = new Set();
  let same = 0;
  const different = [];
  const localStats = await site(lang, "stats");
  for (const g of localStats)
    for (const e of g.entries) {
      if (g.id === "pseudo" || !enStats.has(e.id)) continue;
      const remark = / \([^()#\d]+\)$/;
      const [local, english] = [e.text, enStats.get(e.id)].map((text) => text.replace(remark, ""));
      if (!wanted.has(statKey(english))) continue;
      // The site cross-checks the game files, and gives what they lack.
      if (known.has(statKey(english))) texts.get(statKey(local))?.english.has(statKey(english)) ? same++ : different.push(`${local} = ${english}`);
      else if (statKey(local) !== statKey(english)) { add(local, english); fromSite.add(statKey(english)); }
    }
  const covered = new Set([...texts.values()].flatMap((t) => [...t.english]));

  // Names of what is bought and sold: those mod-data.json lacks, or writes otherwise than the game does now.
  const localItems = await repoe(lang, "base_items");
  const names = {};
  const byName = new Map();
  for (const [id, item] of Object.entries(enItems)) if (item.release_state === "released" && localItems[id]?.name) byName.set(item.name, [...(byName.get(item.name) ?? []), localItems[id].name.trim()]);
  const localStatic = await site(lang, "static");
  for (const g of enStatic) {
    const local = new Map((localStatic.find((x) => x.id === g.id)?.entries ?? []).map((e) => [e.id, e.text?.trim()]));
    for (const e of g.entries) if (local.get(e.id)) byName.set(e.text, [...(byName.get(e.text) ?? []), local.get(e.id)]);
  }
  for (const en of Object.keys(data.exchange)) {
    const mine = data[lang].names[en]?.trim();
    const other = [...new Set(byName.get(en) ?? [])].filter((name) => name !== mine);
    if (other.length) names[en] = other;
  }
  result[lang] = {
    // [local key, English keys, order of the values when it isn't the English one]
    lines: [...texts].sort(([a], [b]) => (a < b ? -1 : 1)).map(([from, { english, order }]) => [from, [...english].sort(), ...(order ? [order] : [])]),
    names,
  };
  report[lang] = {
    lines: `${covered.size}/${wanted.size}`, missing: [...wanted].filter((k) => !covered.has(k)), fromSite: fromSite.size, siteSame: same, siteDifferent: [...new Set(different)],
    ambiguous: [...texts].filter(([, t]) => t.english.size > 1).map(([from, t]) => [from, ...t.english]), reordered: [...texts].filter(([, t]) => t.order).map(([from]) => from),
    skipped: [...skipped], names,
  };
}
await writeFile(new URL("../src/data/local/screen.json", import.meta.url), JSON.stringify(result).replace(/(\["(?:[^"\\]|\\.)*",\[)/g, "\n$1") + "\n");

// --- Skills an item grants, in Spanish: the trade site's names, confirmed by the game files ----------------------
const gameNames = new Map();
const gameName = (en, es) => en && es && gameNames.set(en, (gameNames.get(en) ?? new Set()).add(es.trim()));
const [esItems, esSkills] = [await repoe("es", "base_items"), await repoe("es", "skills")];
for (const [id, item] of Object.entries(enItems)) gameName(item.name, esItems[id]?.name);
for (const [id, skill] of Object.entries(enSkills)) gameName(skill.active_skill?.display_name, esSkills[id]?.active_skill?.display_name);
const skills = new Map(), unverified = new Set();
const skillName = (text, words) => words.exec(text.trim())?.[1].trim();
for (const e of (await site("es", "stats")).flatMap((g) => g.entries)) {
  const en = skillName(enStats.get(e.id) ?? "", /^Grants Skill: (?:Level # )?(.+)$/);
  const es = skillName(e.text, /^Otorga la habilidad: (.+?)(?: de nivel #)?$/);
  if (!en || en.startsWith("DNT")) continue;
  const key = es?.toLowerCase();
  if (!key || ![...(gameNames.get(en) ?? [])].some((name) => name.toLowerCase() === key) || (skills.has(key) && skills.get(key) !== en)) unverified.add(`${en} = ${es}`);
  else skills.set(key, en);
}
const sorted = Object.fromEntries([...skills].sort(([a], [b]) => (a < b ? -1 : 1)));
await writeFile(new URL("../src/data/granted-skills-es.json", import.meta.url), JSON.stringify({ source: `Official trade site, stats list in Spanish and English, each name confirmed by the game files (RePoE), ${result.sources.builtAt}`, skills: sorted }, null, 1) + "\n");
report.skills = { count: skills.size, unverified: [...unverified] };
console.log(JSON.stringify(report, null, 1));
