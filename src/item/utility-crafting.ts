import data from "../data/utility-crafting.json";
import type { ParsedItem } from "./parser";

export interface UtilityPreview { eligible: boolean | null; effect: string; limit?: string; nextSockets?: number; qualityType?: string; replacesQuality?: boolean; consumedEmptySocket?: boolean }
/** Explicit local simulation assumptions; never presented as observations from the game. */
export interface UtilityAssumptions { socketLimit?: number; emptySockets?: number; augmentRestrictionsChecked?: boolean }
export const utilityData = data;
const armour = ["Body Armour", "Helmet", "Gloves", "Boots", "TowerShield", "Targe", "CrestShield", "Buckler", "Focus"];
const martial = ["One Hand Sword", "Two Hand Sword", "One Hand Axe", "Two Hand Axe", "One Hand Mace", "Two Hand Mace", "Claw", "Dagger", "Spear", "Flail", "Warstaff", "Talisman", "Bow", "Crossbow", "TrapTool"];
const texts = (item: ParsedItem) => item.mods.flatMap(m=>m.lines);
export function maximumQuality(item: ParsedItem): number | undefined {
  if (item.language === "fr") return undefined; // Do not silently ignore a translated cap modifier.
  let cap = 20;
  for (const text of texts(item)) {
    const absolute = /^Maximum Quality is (\d+)%/.exec(text);
    if (absolute) return Number(absolute[1]);
    const extra = /^\+(\d+)% to Maximum Quality/.exec(text);
    if (extra) cap += Number(extra[1]);
  }
  return cap;
}
export function utilityPreview(item: ParsedItem, itemClass: string | undefined, name: string, assumptions: UtilityAssumptions = {}): UtilityPreview {
  const no = (limit: string): UtilityPreview => ({eligible:false,effect:"",limit});
  if(item.mirrored || item.sanctified) return no("Mirrored or Sanctified items cannot be modified.");
  const catalyst = data.catalysts.find(c=>c.name===name);
  if(catalyst){
    if(item.corrupted) return no("Corrupted items cannot receive catalyst quality.");
    if(!itemClass) return {eligible:null,effect:catalyst.effect,limit:"Item class is unknown."};
    if(!(catalyst.refined ? itemClass==="Jewel" : ["Ring","Amulet"].includes(itemClass))) return no("This catalyst targets a different item class.");
    const raw=(item.qualityType??"").toLowerCase().replace(/ modifiers?$/,"").replace("attributes","attribute");
    const current=raw==="defence" ? "defences" : raw;
    const tag = catalyst.tag;
    const cap=maximumQuality(item);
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
      if(item.augmentSockets>=assumptions.socketLimit) return no("The assumed socket limit is already reached.");
      return {eligible:true,nextSockets:item.augmentSockets+1,effect:`Under the entered socket-limit assumption: ${item.augmentSockets} → ${item.augmentSockets+1} Augment Sockets.`,limit:"Consumes one Artificer's Orb in the simulation. The base/unique limit is a user-entered assumption, not a value read from the game."};
    }
    return {eligible:null,effect:"Adds one Augment Socket if the item's socket limit allows it.",limit:`Copied sockets: ${item.augmentSockets??"unknown"}. The current base/unique socket limit is not established; no guaranteed new socket count is asserted. One Artificer's Orb per use.`};
  }
  const augment=data.augments.find(a=>a.name===name);
  if(!augment) return no("No verified crafting definition is available.");
  const aliases: Record<string,string>={"Helmets":"Helmet","Body Armours":"Body Armour","Sceptres":"Sceptre","Wands":"Wand","Staves":"Staff","Quarterstaves":"Warstaff","Quarterstaff":"Warstaff","Bows":"Bow","Crossbows":"Crossbow","Spears":"Spear","Talismans":"Talisman","Daggers":"Dagger","Bucklers":"Buckler","One Hand Maces":"One Hand Mace","Two Hand Maces":"Two Hand Mace","One Hand Swords":"One Hand Sword","Two Hand Swords":"Two Hand Sword","One Hand Axes":"One Hand Axe","Two Hand Axes":"Two Hand Axe"};
  const matches = (label: string): boolean => label.split(/, | or /).some(part=>{
    const key=aliases[part]??part;
    return key==="All Equipment" || key===itemClass || key==="Armour" && armour.includes(itemClass??"") || key==="Shields" && ["TowerShield","Targe","CrestShield","Buckler"].includes(itemClass??"") || key==="Martial Weapon" && martial.includes(itemClass??"") || key==="Caster Weapon" && ["Wand","Staff","Sceptre"].includes(itemClass??"") || key==="Weapon" && [...martial,"Wand","Staff","Sceptre"].includes(itemClass??"");
  });
  const effects=augment.effects.filter(e=>!e.bonded && matches(e.text.split(": ")[0]));
  if(!effects.length) return no("No target-specific effect has been verified for this item class.");
  if(item.augmentSockets===0) return no("This item has no Augment Socket.");
  if(assumptions.emptySockets===0) return no("No empty socket in the entered simulation state. Replacing an installed augment is not modelled.");
  if(item.augmentSockets!==undefined && assumptions.emptySockets!==undefined && (assumptions.emptySockets<0 || assumptions.emptySockets>item.augmentSockets || !Number.isInteger(assumptions.emptySockets))) return no("The assumed empty-socket count is inconsistent with the copied socket count.");
  if(assumptions.emptySockets!==undefined && assumptions.emptySockets>0 && assumptions.augmentRestrictionsChecked){
    return {eligible:true,consumedEmptySocket:true,effect:effects.map(e=>e.text).join("\n"),limit:"Under the entered assumptions: consumes one empty socket and one augment. Existing augment effects are preserved. Socket-Bound/character limits were supplied as checked assumptions; Bonded effects and numeric recomputation are not automatically applied."};
  }
  return {eligible:null,effect:effects.map(e=>e.text).join("\n"),limit:"One augment per insertion. Copied S markers do not establish empty slots, installed identities, Socket-Bound state or character-wide limits. Insertion/replacement eligibility and removal of old effects remain conditional. Bonded effects are not included automatically."};
}
