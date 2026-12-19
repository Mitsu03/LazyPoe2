import {it,expect} from "vitest";
import {parseItem} from "./parser";
import {utilityPreview} from "./utility-crafting";
import gloves from "./fixtures/rare-gloves.txt?raw";
const item=parseItem(gloves)!;
it("parses granted skill levels and projects Perfect Flux without changing the copy",()=>{
 const copy=gloves.replace("Item Level: 71","Item Level: 71\n--------\nGrants Skill: Level 17 Fireball");
 const target=parseItem(copy)!;
 expect(target.grantedSkillLevels).toEqual([{name:"Fireball",level:17}]);
 expect(utilityPreview(target,"Wand","Perfect Flux").nextGrantedSkills).toEqual([{name:"Fireball",level:20}]);
 expect(target.grantedSkillLevels![0].level).toBe(17);
 expect(utilityPreview({...target,corrupted:true},"Wand","Perfect Flux").eligible).toBe(false);
 expect(utilityPreview({...target,grantedSkillLevels:[{name:"Fireball",level:20}]},"Wand","Perfect Flux").eligible).toBe(false);
 expect(utilityPreview({...target,gem:{kind:"skill"}},undefined,"Perfect Flux").eligible).toBe(false);
});
it("quotes a verified base recipe and distinguishes bench assumption from observed item state",()=>{
 const target={...item,baseType:"Rusted Cuirass"};
 const preview=utilityPreview(target,"Body Armour","Verisium Runeforging");
 expect(preview.outputBase).toBe("Runeforged Rusted Cuirass");
 expect(preview.materials).toEqual([{name:"Verisium",count:20}]);
 expect(preview.eligible).toBeNull();
 expect(utilityPreview(target,"Body Armour","Verisium Runeforging",{benchUnlocked:true}).eligible).toBe(true);
 expect(utilityPreview(target,"Ring","Verisium Runeforging",{benchUnlocked:true}).eligible).toBe(false);
 expect(utilityPreview({...target,corrupted:true},"Body Armour","Verisium Runeforging").eligible).toBe(false);
 expect(utilityPreview({...target,rarity:"Unique"},"Body Armour","Verisium Runeforging").eligible).toBe(false);
 expect(utilityPreview(item,"Gloves","Verisium Runeforging",{},"Unknown base").eligible).toBeNull();
});
