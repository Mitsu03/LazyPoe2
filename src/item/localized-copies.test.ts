import { describe, expect, it } from "vitest";
import skillsEs from "../data/granted-skills-es.json";
import modData from "../data/mod-data.json";
import { craftContext, craftMethods, methodStatus } from "./craft-catalogue";
import { newSession, startCraft } from "./craft-simulation";
import { parseItem, type ParsedItem } from "./parser";
import type { ModData } from "./possible-mods";
import { tradeRows } from "./trade";
import { maximumQuality, utilityPreview } from "./utility-crafting";

const data = modData as unknown as ModData;
const es = (...sections: string[]) => parseItem(["Clase de objeto: Varitas\nRareza: Raro\nX\nY", ...sections, "Nivel de objeto: 80"].join("\n--------\n"))!;
const fr = (...sections: string[]) => parseItem(["Classe d'objet: Baguettes\nRareté: Rare\nX\nY", ...sections, "Niveau de l'objet: 80"].join("\n--------\n"))!;
const withMod = (item: ParsedItem, line: string): ParsedItem => ({ ...item, mods: [{ kind: "implicit", tags: [], lines: [line] }] });

describe("Spanish and French copies", () => {
  it("read the stack size, by the official site's words too", () => {
    expect(es("Tamaño de la pila: 1.234/5000").stackSize).toBe(1234);
    expect(fr("Taille de l'ensemble: 12/20").stackSize).toBe(12);
    expect(fr("Taille de la pile: 3/20").stackSize).toBe(3);
  });
  it("read granted skills and their level, wherever it is written", () => {
    expect(es("Otorga la habilidad: Pacto abisal de nivel 17").grantedSkillLevels).toEqual([{ name: "Pacto abisal", level: 17 }]);
    expect(es("Otorga la habilidad: Pacto abisal de nivel 17 (augmented)").grantedSkillLevels).toEqual([{ name: "Pacto abisal (augmented)", level: 17 }]);
    expect(fr("Octroie l'Aptitude: Niveau 11 Drain de mana").grantedSkillLevels).toEqual([{ name: "Drain de mana", level: 11 }]);
    // A skill without a level is shown, its level left unknown.
    const parry = es("Otorga la habilidad: Parada");
    expect([parry.grantedSkills, parry.grantedSkillLevels]).toEqual([["Otorga la habilidad: Parada"], undefined]);
  });
  it("search granted skills by the official filter", () => {
    const row = (item: ParsedItem) => tradeRows(item, data).rows.find((r) => r.group === "skill");
    for (const item of [es("Otorga la habilidad: Pacto abisal de nivel 17"), fr("Octroie l’Aptitude : Niveau 17 Drain de mana")]) {
      expect(row(item)).toMatchObject({ value: 17, target: { kind: "stat", id: expect.stringMatching(/^skill\./) } });
    }
  });
  it("search every granted skill of the official Spanish list like its English line", () => {
    const row = (item: ParsedItem) => tradeRows(item, data).rows.find((r) => r.group === "skill");
    const en = (line: string) => parseItem(["Item Class: Wands\nRarity: Rare\nX\nY", line, "Item Level: 80"].join("\n--------\n"))!;
    expect(Object.keys(skillsEs.skills)).toHaveLength(217);
    for (const [name, english] of Object.entries(skillsEs.skills)) {
      const mine = row(es(`Otorga la habilidad: ${name} de nivel 17`));
      expect(mine?.target, name).toEqual(row(en(`Grants Skill: Level 17 ${english}`))!.target);
      expect(mine!.value).toBe(17);
    }
    // Without a level: the skill's own stat when it has one.
    expect(row(es("Otorga la habilidad: Pureza de fuego"))!.target).toEqual(row(en("Grants Skill: Purity of Fire"))!.target);
    expect(row(es("Otorga la habilidad: Parada"))).toMatchObject({ target: { id: "skill.parry" }, flag: true });
    expect(row(es("Otorga la habilidad: Pacto abisal de nivel 17 (aumentado)"))).toMatchObject({ value: 17 });
    expect(row(es("Otorga la habilidad: Nombre inventado de nivel 17"))).toBeUndefined();
  });
  it("Perfect Flux keeps the line in the item's language, and refuses an augmented level", () => {
    const item = es("Otorga la habilidad: Pacto abisal de nivel 17");
    const method = craftMethods(data).find((m) => m.name === "Perfect Flux")!;
    const ctx = craftContext(item, data);
    const stage = startCraft(method, methodStatus(method, ctx), ctx, newSession(item).start);
    const end = stage.type === "confirm" ? stage.next() : stage;
    expect(end.type === "done" && end.state.item.grantedSkills).toEqual(["Otorga la habilidad: Pacto abisal de nivel 20"]);
    expect(utilityPreview(es("Otorga la habilidad: Pacto abisal de nivel 17 (aumentado)"), "Wand", "Perfect Flux").eligible).toBeNull();
  });
  it("read the maximum quality from the official texts, and say it is unknown for other words", () => {
    const base = es();
    expect(maximumQuality(base)).toBe(20);
    expect(maximumQuality(fr())).toBe(20);
    expect(maximumQuality(withMod(base, "+20% a la calidad máxima"))).toBe(40);
    expect(maximumQuality(withMod(base, "La calidad máxima es 40%"))).toBe(40);
    expect(maximumQuality(withMod(fr(), "+5(3-7)% à la Qualité maximale"))).toBe(25);
    expect(maximumQuality(withMod(fr(), "La Qualité maximale est 40%"))).toBe(40);
    expect(maximumQuality(withMod(base, "Calidad máxima aumentada en 20"))).toBeUndefined();
    expect(maximumQuality(withMod(fr(), "Qualité maximum : 40"))).toBeUndefined();
  });
  it("a quality type in unknown words is neither added to nor replaced silently", () => {
    const ring = { ...es(), quality: 20, qualityType: "Modificadores de vida" };
    const preview = utilityPreview(ring, "Ring", "Flesh Catalyst");
    expect(preview).toMatchObject({ eligible: true, unknownQualityType: true, qualityType: "life" });
    expect(preview.replacesQuality).toBeUndefined();
    expect(utilityPreview({ ...ring, qualityType: "Life Modifiers" }, "Ring", "Flesh Catalyst").eligible).toBe(false);
  });
});
