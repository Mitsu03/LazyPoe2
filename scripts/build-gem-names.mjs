// Builds src/data/gem-names.json: the French and Spanish names of the gems the trade site knows, from
// the game files (RePoE's export, by id). mod-data.json has none of them; the other languages have
// theirs in src/data/local/. Run it again after a patch that adds gems: node scripts/build-gem-names.mjs
import { writeFile } from "node:fs/promises";
import { GGG_USER_AGENT } from "./user-agent.mjs";

const REPOE = "https://repoe-fork.github.io/poe2/";
async function get(url) {
  const r = await fetch(url, { headers: { "User-Agent": GGG_USER_AGENT }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r;
}
const json = async (url) => (await get(url)).json();

const version = (await (await get(`${REPOE}version.txt`)).text()).trim();
const english = await json(`${REPOE}base_items.min.json`);
const site = (await json("https://www.pathofexile.com/api/trade2/data/items")).result.find((g) => g.id === "gem").entries;
const traded = new Set(site.map((e) => e.type).filter((n) => !/^Uncut /.test(n)));
const ids = Object.entries(english).filter(([, i]) => /^(?:Active|Support|Meta) Skill Gem$/.test(i.item_class) && i.release_state === "released" && traded.has(i.name));

const out = { version, source: `${REPOE}, https://www.pathofexile.com/api/trade2/data/items` };
for (const [code, folder] of [["fr", "French"], ["es", "Spanish"]]) {
  const local = await json(`${REPOE}${folder}/base_items.min.json`);
  const names = {};
  for (const [id, { name }] of ids) if (local[id]?.name) names[name] ??= local[id].name.trim();
  if (Object.keys(names).length < 900) throw new Error(`${folder}: only ${Object.keys(names).length} gem names`);
  out[code] = Object.fromEntries(Object.entries(names).sort(([a], [b]) => (a < b ? -1 : 1)));
}
await writeFile(new URL("../src/data/gem-names.json", import.meta.url), JSON.stringify(out));
console.log(version, Object.keys(out.fr).length, "French,", Object.keys(out.es).length, "Spanish, of", traded.size);
