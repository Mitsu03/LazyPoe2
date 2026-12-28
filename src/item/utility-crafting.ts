import data from "../data/utility-crafting.json";
import type { ParsedItem } from "./parser";
import { ALL_WORDS, everyWord, firstMatch } from "./game-words";
import { englishLine, statKey } from "./french";
import type { ModData } from "./possible-mods";
import { specialisedPreview } from "./specialised-crafting";
import runeforging from "../data/runeforging.json";
import kalguuran from "../data/kalguuran-skills.json";

export interface UtilityPreview { eligible: boolean | null; effect: string; limit?: string; nextSockets?: number; qualityType?: string; replacesQuality?: boolean; unknownQualityType?: boolean; consumedEmptySocket?: boolean; replacesAugment?: boolean; nextQuality?: number; qualityRange?: [number,number]; mayCorrupt?: boolean; materials?:{name:string;count:number}[]; outputBase?:string; nextGrantedSkills?:{name:string;level:number}[] }
/** Explicit local simulation assumptions; never presented as observations from the game. */
export interface UtilityAssumptions { socketLimit?: number; emptySockets?: number; augmentRestrictionsChecked?: boolean; replaceAugment?: boolean; benchUnlocked?:boolean;
  /** The limit is the usual one (withUsualSockets), not entered. Never saved. */
  usualLimit?: boolean }
export const utilityData = data;
export const thaumaturgicFluxes=kalguuran.levels.map(level=>`Thaumaturgic Flux (Level ${level})`);
const armour = ["Body Armour", "Helmet", "Gloves", "Boots", "TowerShield", "Targe", "CrestShield", "Buckler", "Focus"];
const martial = ["One Hand Sword", "Two Hand Sword", "One Hand Axe", "Two Hand Axe", "One Hand Mace", "Two Hand Mace", "Claw", "Dagger", "Spear", "Flail", "Warstaff", "Talisman", "Bow", "Crossbow", "TrapTool"];
const texts = (item: ParsedItem) => item.mods.flatMap(m=>m.lines);
type Augment = (typeof data.augments)[number];
const AUGMENT_CLASSES: Record<string,string>={"Helmets":"Helmet","Body Armours":"Body Armour","Sceptres":"Sceptre","Wands":"Wand","Staves":"Staff","Quarterstaves":"Warstaff","Quarterstaff":"Warstaff","Bows":"Bow","Crossbows":"Crossbow","Spears":"Spear","Talismans":"Talisman","Daggers":"Dagger","Bucklers":"Buckler","One Hand Maces":"One Hand Mace","Two Hand Maces":"Two Hand Mace","One Hand Swords":"One Hand Sword","Two Hand Swords":"Two Hand Sword","One Hand Axes":"One Hand Axe","Two Hand Axes":"Two Hand Axe"};
/** Whether an effect's target ("Boots", "Wand or Staff") covers this item class. */
const covers = (label: string, itemClass: string | undefined): boolean => label.split(/, | or /).some(part=>{
  const key=AUGMENT_CLASSES[part]??part;
  return key==="All Equipment" || key===itemClass || key==="Armour" && armour.includes(itemClass??"") || key==="Shields" && ["TowerShield","Targe","CrestShield","Buckler"].includes(itemClass??"") || key==="Martial Weapon" && martial.includes(itemClass??"") || key==="Caster Weapon" && ["Wand","Staff","Sceptre"].includes(itemClass??"") || key==="Weapon" && [...martial,"Wand","Staff","Sceptre"].includes(itemClass??"");
});
/** The effects an augment has on this item class, Bonded ones left out. */
export function augmentEffects(augment: Augment, itemClass: string | undefined): string[] {
  return augment.effects.filter(e=>!e.bonded && covers(e.text.split(": ")[0], itemClass)).map(e=>e.text);
}
/** The same, with the effects whose target isn't read ("Other Shields"): they may be this item's too. */
export function maybeAugmentEffects(augment: Augment, itemClass: string | undefined): string[] {
  const unread = (label: string) => ![...armour,...martial,"Wand","Staff","Sceptre"].some(c=>covers(label,c));
  return augment.effects.filter(e=>!e.bonded && (covers(e.text.split(": ")[0], itemClass) || unread(e.text.split(": ")[0]))).map(e=>e.text);
}
/** The game's own text: "Once socketed it cannot be retrieved or replaced." */
const irreplaceable = (augment: Augment) => /cannot be retrieved or replaced/.test(augment.directions ?? "");
/** The item classes an Artificer's Orb adds an Augment Socket to. */
export const takesSockets = (itemClass: string | undefined) => !!itemClass && [...armour,...martial,"Wand","Staff"].includes(itemClass);
/** Augment Sockets an item of this base can usually have. No official text: four guides agree, two on shields
 *  (docs/crafting-remaining-mechanics.md). They only say one-handed and two-handed: the base's own tags tell
 *  which. Undefined for what they don't settle: caster weapons, Talisman, Focus, Buckler, Targe; and
 *  Traps, two-handed by their tags but one-handed in gear-slots.ts. */
export function usualSockets(base: { itemClass: string; tags?: string[] } | undefined): number | undefined {
  if (!base) return undefined;
  if (base.itemClass === "Body Armour") return 2;
  if (["Helmet", "Gloves", "Boots", "TowerShield", "CrestShield"].includes(base.itemClass)) return 1;
  if (!martial.includes(base.itemClass) || ["Talisman", "TrapTool"].includes(base.itemClass)) return undefined;
  return base.tags?.includes("twohand") ? 2 : base.tags?.includes("onehand") ? 1 : undefined;
}
/** The assumptions with the usual socket limit, unless one was entered or the item already has more. */
export function withUsualSockets(assumptions: UtilityAssumptions, item: ParsedItem, base: Parameters<typeof usualSockets>[0]): UtilityAssumptions {
  const usual = usualSockets(base);
  if (assumptions.socketLimit !== undefined || usual === undefined || (item.augmentSockets ?? 0) > usual) return assumptions;
  return { ...assumptions, socketLimit: usual, usualLimit: true };
}
const english = (text: string) => `${statKey(text)}|${(text.match(/\d+(?:\.\d+)?/g) ?? []).join()}`;
/** What fills the sockets, as the item's lines show it. `exact`: socketed by a step, so its lines are
 *  known to be one augment's. A copied line may add several augments up, or be one of several of the same. */
export interface SocketedEffect { lines: number[]; exact: boolean; fixed: boolean }
export function socketedEffects(item: ParsedItem, itemClass: string | undefined, mods?: ModData): SocketedEffect[] {
  const known = data.augments.map(augment=>({augment,effects:augmentEffects(augment,itemClass)})).filter(x=>x.effects.length);
  const out: SocketedEffect[] = [];
  /** A line copied from a game in another language, read back in English. */
  const isEffect = (effect: string, line: string) => effect === line || !!mods && item.language !== "en" && english(effect) === english(englishLine(line, mods));
  for(let i=0;i<item.runes.length;){
    // A step writes the whole effect, target included; a copied line has no target.
    const added = known.filter(x=>x.effects.every((e,n)=>item.runes[i+n]===e)).sort((a,b)=>b.effects.length-a.effects.length);
    const size = added[0]?.effects.length ?? 1;
    const same = added.length ? added.filter(x=>x.effects.length===size) : known.filter(x=>x.effects.some(e=>isEffect(e.slice(e.indexOf(": ")+2),item.runes[i]!)));
    out.push({lines:Array.from({length:size},(_,n)=>i+n), exact:!!added.length, fixed:same.length>0 && same.every(x=>irreplaceable(x.augment))});
    i+=size;
  }
  return out;
}
/** The official texts in the game's languages (the trade site's own lists). */
const CAP_IS = everyWord((w) => w.cap.is);
const CAP_MORE = everyWord((w) => w.cap.more);
const CAP_WORDS = everyWord((w) => w.cap.words);
export function maximumQuality(item: ParsedItem): number | undefined {
  let cap = 20;
  // A socketed effect a step added starts with its target: "One Hand Maces: Maximum Quality is 40%".
  for (const text of [...texts(item), ...item.runes.map(line=>line.replace(/^[^:]+: /,""))]) {
    const absolute = firstMatch(CAP_IS, text);
    if (absolute) return Number(absolute[1]);
    const extra = firstMatch(CAP_MORE, text);
    if (extra) cap += Number(extra[1]);
    // About the cap in words LazyPoe2 doesn't know: not ignored, which would leave 20%.
    else if (firstMatch(CAP_WORDS, text)) return undefined;
  }
  return cap;
}
export function utilityPreview(item: ParsedItem, itemClass: string | undefined, name: string, assumptions: UtilityAssumptions = {}, baseName=item.baseType): UtilityPreview {
  const special=specialisedPreview(item,itemClass,name);
  if(special)return special;
  const no = (limit: string): UtilityPreview => ({eligible:false,effect:"",limit});
  // Augment insertion is an explicit exception to equipment immutability.
  if((item.mirrored || item.sanctified) && !data.augments.some(a=>a.name===name)) return no("Mirrored or Sanctified items cannot be modified.");
  if(thaumaturgicFluxes.includes(name)){
    if(item.corrupted||item.gem?.kind!=="skill"||!item.gem.kalguuran)return no("Requires an uncorrupted identified Kalguuran Skill Gem.");
    const target=Number(/Level (\d+)/.exec(name)![1]);
    if(item.gem.level===undefined || item.gem.augmentedLevel)return {eligible:null,effect:`Upgrades a Kalguuran Skill Gem to Level ${target}.`,limit:"An unaugmented current gem level is not established. One selected Flux per use; no numeric skill effects are inferred."};
    if(item.gem.level>=target)return no("The gem is already at or above the Flux target level.");
    return {eligible:true,nextGrantedSkills:[{name:item.baseType,level:target}],effect:`Kalguuran gem level: ${item.gem.level} → ${target}.`,limit:"One selected Flux. Support sockets and quality are preserved; skill-specific stat changes are not recalculated."};
  }
  if(name==="Perfect Flux"){
    if(item.corrupted||item.gem)return no("Requires modifiable equipment with granted skills, not a loose gem.");
    const skills=item.grantedSkillLevels;
    if(!skills?.length)return {eligible:null,effect:"Upgrades the skills granted by an item to Level 20.",limit:"Granted skill identities and levels were not recognised in this copy. One Perfect Flux per use."};
    if(skills.every(s=>s.level>=20))return no("No recognised granted skill is below Level 20.");
    if(skills.some(s=>s.level>20 || /\([^)]*\)$/.test(s.name)))return {eligible:null,effect:"Upgrades inherent skills to Level 20.",limit:"The copied levels include an augmented/above-20 value; base and added skill levels cannot be separated safely."};
    return {eligible:true,nextGrantedSkills:skills.map(s=>({...s,level:20})),effect:skills.map(s=>`${s.name}: Level ${s.level} → 20`).join("\n"),limit:"One Perfect Flux. Skill-specific numeric effects are not recalculated."};
  }
  if(name==="Verisium Runeforging"){
    if(item.corrupted)return no("Corrupted items cannot be Runeforged.");
    const recipes=runeforging.recipes.filter(r=>r.input===baseName && (r.oreInput || (item.rarity==="Unique" ? r.inputUnique===(item.englishName??item.name) : !r.inputUnique)));
    if(recipes.length!==1)return {eligible:null,effect:"Transforms the equipment base at the Verisium Anvil.",limit:"No single verified recipe matches this base. Unique upgrades, special materials and bench state are not inferred."};
    const recipe=recipes[0];
    if(!recipe.oreInput && itemClass && itemClass!==recipe.itemClass)return no("Copied item class does not match this base transformation.");
    return {eligible:assumptions.benchUnlocked && (!!itemClass || recipe.oreInput) ? true : null,outputBase:recipe.output,materials:recipe.materials,effect:`Verified transformation: ${recipe.inputUnique?recipe.inputUnique+' ':''}${recipe.input} → ${recipe.output}.`,limit:"The listed materials are the verified recipe cost. Bench unlock is only an entered assumption. Final values with local modifiers/quality and random unique variants are not recalculated or asserted."};
  }
  if(name==="Gemcutter's Prism" || /^(Lesser|Greater|Perfect) Jeweller's Orb$/.test(name)){
    if(item.gem?.kind!=="skill") return no("Requires a copied Skill Gem, not a support, uncut gem or granted skill.");
    if(item.corrupted) return no("Corrupted gems cannot use this currency.");
    if(name==="Gemcutter's Prism"){
      const quality=item.quality??0;
      if(quality>=20) return no("Gem quality is already at or above 20%.");
      return {eligible:true,nextQuality:Math.min(20,quality+5),effect:`Gem quality: ${quality}% → ${Math.min(20,quality+5)}%.`,limit:"One Gemcutter's Prism. This does not recalculate the skill-specific quality bonus."};
    }
    const target=name.startsWith("Lesser")?3:name.startsWith("Greater")?4:5;
    const sockets=item.gem.supportSockets;
    if(sockets===undefined) return {eligible:null,effect:`Sets the Skill Gem to ${target} Support Gem Sockets.`,limit:"Current support socket count is not present in this copy. One orb per use."};
    if(sockets>=target) return no("This gem already has at least the target number of support sockets.");
    return {eligible:true,nextSockets:target,effect:`Support Gem Sockets: ${sockets} → ${target}.`,limit:"One selected Jeweller's Orb; support sockets are distinct from equipment Augment Sockets."};
  }
  if(/^Vaal (Armourer's|Blacksmith's|Arcanist's|Catalysing) Infuser$/.test(name)){
    if(item.corrupted) return no("This item is already Corrupted.");
    const targets=name.includes("Armourer")?armour:name.includes("Blacksmith")?martial:name.includes("Arcanist")?["Wand","Staff","Sceptre"]:["Ring","Amulet"];
    if(!itemClass || !targets.includes(itemClass)) return no("This Infuser targets a different item class.");
    const cap=maximumQuality(item);
    if(cap===undefined || item.quality===undefined) return {eligible:null,effect:"Raises quality beyond maximum, with a chance of Corrupting the item.",limit:"Copied quality and maximum quality must be established; one Infuser per use."};
    const q=item.quality;
    if(q<cap) return no("Infusers require quality at or above maximum quality.");
    if(q>=cap+10) return no("The additional 10% quality ceiling is reached.");
    return {eligible:true,qualityRange:[q+1,cap+10],mayCorrupt:true,effect:`Quality improves above ${q}%, up to ${cap+10}%; the item may become Corrupted.`,limit:"One Infuser. This is a conservative possible range, not a per-use roll table. Quality increment and corruption probabilities are not asserted."};
  }
  const catalyst = data.catalysts.find(c=>c.name===name);
  if(catalyst){
    if(item.corrupted) return no("Corrupted items cannot receive catalyst quality.");
    if(!itemClass) return {eligible:null,effect:catalyst.effect,limit:"Item class is unknown."};
    if(!(catalyst.refined ? itemClass==="Jewel" : ["Ring","Amulet"].includes(itemClass))) return no("This catalyst targets a different item class.");
    const raw=(item.qualityType??"").toLowerCase().replace(/ modifiers?$/,"").replace("attributes","attribute");
    const current=raw==="defence" ? "defences" : ALL_WORDS.flatMap(w=>w.catalysts??[]).find(([re])=>re.test(raw))?.[1] ?? raw;
    const tag = catalyst.tag;
    const cap=maximumQuality(item);
    // A type LazyPoe2 can't read (another language): what this catalyst does to it isn't known.
    if(current && !data.catalysts.some(c=>c.tag===current)) return {eligible:true,effect:catalyst.effect,qualityType:tag,unknownQualityType:true,
      limit:"LazyPoe2 doesn't recognise the copied item's quality type in this language, so it can't tell whether this catalyst adds to it or replaces it: enter the quality you see in the game after it."};
    if(current===tag && cap!==undefined && (item.quality??0)>=cap) return no("This quality type is already at its maximum.");
    return {eligible:true,effect:catalyst.effect,qualityType:tag,replacesQuality:!!current && current!==tag,
      limit:`One catalyst per use. Other quality types are replaced, not added together. ${cap===undefined?"Maximum quality is not established for this copy.":`Maximum quality: ${cap}%.`} Exact per-use increase and numerical modifier recalculation are not modelled.`};
  }
  if(name==="Ancient Infuser"){
    if(item.corrupted) return no("This tablet is already Corrupted.");
    if(itemClass!=="TowerAugmentation") return no("Ancient Infuser targets a Tablet, not equipment sockets.");
    return {eligible:true,effect:"Modifies the Tablet unpredictably and Corrupts it.",limit:"One Ancient Infuser. Exact random outcome and weights are unavailable; this operation is only a preview."};
  }
  if(name==="Artificer's Orb"){
    if(item.corrupted) return no("Corrupted items cannot receive an Artificer's Orb.");
    if(!itemClass || ![...armour,...martial,"Wand","Staff"].includes(itemClass)) return no("This item class cannot receive this socket currency.");
    if(texts(item).some(t=>/Bejewelled|cannot (?:have|gain).*Augment Sockets/i.test(t))) return no("This item cannot gain Augment Sockets.");
    if(item.augmentSockets!==undefined && assumptions.socketLimit!==undefined && Number.isInteger(assumptions.socketLimit) && assumptions.socketLimit>=0){
      // Not a refusal: an Exceptional item may have one more.
      if(assumptions.usualLimit) return item.augmentSockets>=assumptions.socketLimit
        ? {eligible:null,effect:"Adds one Augment Socket if the item's socket limit allows it.",limit:"It already has the usual number of Augment Sockets for this type of item, from player guides. An Exceptional item may have one more: change the limit if yours can."}
        : {eligible:true,nextSockets:item.augmentSockets+1,effect:`Under the usual limit for this type of item: ${item.augmentSockets} → ${item.augmentSockets+1} Augment Sockets.`,limit:"Consumes one Artificer's Orb in the simulation. The limit comes from player guides, not from the game: an Exceptional item may have one more."};
      if(item.augmentSockets>=assumptions.socketLimit) return no("The assumed socket limit is already reached.");
      return {eligible:true,nextSockets:item.augmentSockets+1,effect:`Under the entered socket-limit assumption: ${item.augmentSockets} → ${item.augmentSockets+1} Augment Sockets.`,limit:"Consumes one Artificer's Orb in the simulation. The base/unique limit is a user-entered assumption, not a value read from the game."};
    }
    return {eligible:null,effect:"Adds one Augment Socket if the item's socket limit allows it.",limit:`Copied sockets: ${item.augmentSockets??"unknown"}. The current base/unique socket limit is not established; no guaranteed new socket count is asserted. One Artificer's Orb per use.`};
  }
  const augment=data.augments.find(a=>a.name===name);
  if(!augment) return no("No verified crafting definition is available.");
  if(!itemClass || ![...armour,...martial,"Wand","Staff","Sceptre","Ring","Amulet","Belt","Quiver"].includes(itemClass)) return no("Augment insertion requires a known equipment class.");
  if(assumptions.emptySockets!==undefined && (!Number.isFinite(assumptions.emptySockets) || !Number.isInteger(assumptions.emptySockets) || assumptions.emptySockets<0)) return no("The empty-socket count must be zero or a whole number above it.");
  const effects=augmentEffects(augment,itemClass);
  if(!effects.length) return no("No target-specific effect has been verified for this item class.");
  if(item.augmentSockets===0) return no("This item has no Augment Socket.");
  if(item.augmentSockets!==undefined && assumptions.emptySockets!==undefined && assumptions.emptySockets>item.augmentSockets) return no("The assumed empty-socket count is inconsistent with the copied socket count.");
  if(assumptions.replaceAugment){
    if(!item.runes.length || item.augmentSockets!==undefined && assumptions.emptySockets===item.augmentSockets) return no("No socketed augment to replace: the item shows no augment effect, or all its sockets are said to be empty.");
    return {eligible:assumptions.augmentRestrictionsChecked ? true : null,replacesAugment:true,effect:effects.join("\n"),limit:"Takes the place of the socketed augment you choose, which is lost. The game's own text says it of most augments: they can't be retrieved, but another one can replace them. A few say they can't be replaced. The copy doesn't say which augments are socketed, nor whether one is Socket-Bound. Whether a Socket-Bound augment can be replaced isn't established."};
  }
  if(assumptions.emptySockets===0) return no("No empty socket, by your assumptions. To put this augment in the place of a socketed one, tick the replacement.");
  if(assumptions.emptySockets!==undefined && assumptions.augmentRestrictionsChecked){
    return {eligible:true,consumedEmptySocket:true,effect:effects.join("\n"),limit:"Under the entered assumptions: consumes one empty socket and one augment. Existing augment effects are preserved. Socket-Bound/character limits were supplied as checked assumptions; Bonded effects and numeric recomputation are not automatically applied."};
  }
  return {eligible:null,effect:effects.join("\n"),limit:"One augment per insertion. Copied S markers do not establish empty slots, installed identities, Socket-Bound state or character-wide limits. Insertion/replacement eligibility and removal of old effects remain conditional. Bonded effects are not included automatically."};
}
