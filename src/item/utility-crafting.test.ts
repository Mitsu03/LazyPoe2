import { describe, expect, it } from "vitest";
import { parseItem } from "./parser";
import gloves from "./fixtures/rare-gloves.txt?raw";
import mods from "../data/mod-data.json";
import { utilityData, utilityPreview, maximumQuality, usualSockets, withUsualSockets } from "./utility-crafting";
const item=parseItem(gloves)!;
it("covers both catalyst families with current explicit target rules",()=>{
  expect(utilityData.catalysts).toHaveLength(26);
  expect(utilityData.catalysts.filter(c=>c.refined)).toHaveLength(13);
  expect(utilityPreview(item,"Ring","Flesh Catalyst").eligible).toBe(true);
  expect(utilityPreview(item,"Jewel","Flesh Catalyst").eligible).toBe(false);
  expect(utilityPreview(item,"Jewel","Refined Flesh Catalyst").eligible).toBe(true);
  expect(utilityPreview(item,"Ring","Refined Flesh Catalyst").eligible).toBe(false);
});
it("replaces catalyst types instead of stacking them and respects explicit maximum quality",()=>{
  const ring={...item,quality:20,qualityType:"Attack Modifiers"};
  const change=utilityPreview(ring,"Ring","Flesh Catalyst");
  expect(change.replacesQuality).toBe(true);
  expect(change.qualityType).toBe("life");
  expect(utilityPreview({...item,quality:20,qualityType:"Life Modifiers"},"Ring","Flesh Catalyst").eligible).toBe(false);
  const breach={...item,quality:20,qualityType:"Life Modifiers",mods:[{...item.mods[0],lines:["+20% to Maximum Quality"]}]};
  expect(maximumQuality(breach)).toBe(40);
  expect(utilityPreview(breach,"Ring","Flesh Catalyst").eligible).toBe(true);
  expect(utilityPreview({...breach,corrupted:true},"Ring","Flesh Catalyst").eligible).toBe(false);
});
it("Ancient Infuser corrupts tablets and never pretends to add equipment sockets",()=>{
  expect(utilityPreview(item,"Gloves","Ancient Infuser").eligible).toBe(false);
  expect(utilityPreview(item,"TowerAugmentation","Ancient Infuser").effect).toContain("Corrupts");
  expect(utilityPreview({...item,corrupted:true},"TowerAugmentation","Ancient Infuser").eligible).toBe(false);
});
it("does not guess socket capacity or installed contents from clipboard S markers",()=>{
  const socket=utilityPreview(item,"Gloves","Artificer's Orb");
  expect(socket.eligible).toBeNull();
  expect(socket.nextSockets).toBeUndefined();
  expect(utilityPreview(item,"Ring","Artificer's Orb").eligible).toBe(false);
  expect(utilityPreview({...item,corrupted:true},"Gloves","Artificer's Orb").eligible).toBe(false);
});
it("shows target-specific augment effects without silently activating Bonded effects",()=>{
  const iron=utilityPreview(item,"Bow","Iron Rune");
  expect(iron.effect).toContain("Physical");
  expect(iron.effect).not.toContain("Socketed");
  expect(iron.eligible).toBeNull();
  expect(utilityPreview(item,"Wand","Iron Rune").effect).toContain("40% increased Spell Damage");
  expect(utilityPreview(item,"Staff","Iron Rune").effect).toContain("40% increased Spell Damage");
  expect(utilityPreview({...item,augmentSockets:0},"Bow","Iron Rune").eligible).toBe(false);
  expect(utilityPreview(item,"Ring","Iron Rune").eligible).toBe(false);
});
it("projects socket addition and insertion from explicit simulation state without changing the input",()=>{
  const original=JSON.stringify(item);
  expect(utilityPreview(item,"Gloves","Artificer's Orb",{socketLimit:2}).nextSockets).toBe(2);
  expect(utilityPreview(item,"Gloves","Artificer's Orb",{socketLimit:1}).eligible).toBe(false);
  const inserted=utilityPreview(item,"Bow","Iron Rune",{emptySockets:1,augmentRestrictionsChecked:true});
  expect(inserted.eligible).toBe(true);
  expect(inserted.consumedEmptySocket).toBe(true);
  expect(utilityPreview(item,"Bow","Iron Rune",{emptySockets:0,augmentRestrictionsChecked:true}).eligible).toBe(false);
  expect(utilityPreview(item,"Bow","Iron Rune",{emptySockets:2,augmentRestrictionsChecked:true}).eligible).toBe(false);
  expect(JSON.stringify(item)).toBe(original);
});
it("All Equipment never accepts unknown or non-equipment classes",()=>{
  const augment=utilityData.augments.find(a=>a.effects.some(e=>!e.bonded && e.text.startsWith("All Equipment: ")))!;
  expect(augment).toBeDefined();
  for(const cls of [undefined,"Unknown","Map","TowerAugmentation","Jewel","Skill Gem"]){
    expect(utilityPreview(item,cls,augment.name,{emptySockets:1,augmentRestrictionsChecked:true}).eligible).toBe(false);
  }
});
it("validates empty sockets even when the copied socket count is unknown",()=>{
  const unknown={...item,augmentSockets:undefined};
  for(const emptySockets of [NaN,Infinity,-Infinity,0,-1,0.5]){
    expect(utilityPreview(unknown,"Bow","Iron Rune",{emptySockets,augmentRestrictionsChecked:true}).eligible).toBe(false);
  }
  expect(utilityPreview(unknown,"Bow","Iron Rune",{emptySockets:1,augmentRestrictionsChecked:true}).eligible).toBe(true);
});
it("permits augment insertion on otherwise immutable equipment, without permitting ordinary currency",()=>{
  for(const state of [{corrupted:true},{mirrored:true},{sanctified:true}]){
    const target={...item,...state};
    expect(utilityPreview(target,"Bow","Iron Rune",{emptySockets:1,augmentRestrictionsChecked:true}).eligible).toBe(true);
    expect(utilityPreview(target,"Bow","Artificer's Orb",{socketLimit:2}).eligible).toBe(false);
  }
});
describe("the usual socket limit", () => {
  const bases = mods.bases as unknown as Record<string, { itemClass: string; tags: string[] }>;
  const baseOf = (itemClass: string) => Object.values(bases).find((b) => b.itemClass === itemClass)!;
  const orb = (sockets: number | undefined, itemClass: string, entered = {}) => {
    const target = { ...item, augmentSockets: sockets };
    return utilityPreview(target, itemClass, "Artificer's Orb", withUsualSockets(entered, target, baseOf(itemClass)));
  };
  it("is the one the guides agree on, for every base of the class, and nothing for the others", () => {
    const two = ["Body Armour", "Two Hand Sword", "Two Hand Axe", "Two Hand Mace", "Warstaff", "Bow", "Crossbow"];
    const one = ["One Hand Sword", "One Hand Axe", "One Hand Mace", "Spear", "Claw", "Dagger", "Flail", "Helmet", "Gloves", "Boots", "TowerShield", "CrestShield"];
    for (const [name, base] of Object.entries(bases))
      expect([name, usualSockets(base)]).toEqual([name, two.includes(base.itemClass) ? 2 : one.includes(base.itemClass) ? 1 : undefined]);
    for (const c of ["Wand", "Sceptre", "Staff", "Focus", "Buckler", "Targe", "Talisman", "TrapTool", "Quiver", "Ring"]) expect([c, usualSockets(baseOf(c))]).toEqual([c, undefined]);
    // Hands the data doesn't give: nothing.
    expect([usualSockets({ itemClass: "Spear", tags: [] }), usualSockets(undefined)]).toEqual([undefined, undefined]);
  });
  it("is used until a limit is entered, and never refuses an item that has as many or more", () => {
    expect(orb(1, "Body Armour")).toMatchObject({ eligible: true, nextSockets: 2, limit: expect.stringContaining("player guides") });
    expect(orb(2, "Body Armour")).toMatchObject({ eligible: null, limit: expect.stringContaining("Exceptional") });
    expect(orb(3, "Body Armour")).toMatchObject({ eligible: null, limit: expect.stringContaining("not established") });
    expect(orb(undefined, "Body Armour")).toMatchObject({ eligible: null, limit: expect.stringContaining("unknown") });
    expect(orb(2, "Body Armour", { socketLimit: 3 })).toMatchObject({ eligible: true, nextSockets: 3, limit: expect.stringContaining("user-entered") });
    expect(orb(0, "Body Armour", { socketLimit: 0 }).eligible).toBe(false);
    expect(orb(1, "Wand").eligible).toBeNull();
    expect(orb(0, "Quiver").eligible).toBe(false);
  });
});
