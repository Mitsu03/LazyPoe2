import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import { parseItem } from "./parser";
import { frenchModText, resolveFrench, statKey } from "./french";
import { currentModTiers, possibleMods, type ModData } from "./possible-mods";
import { applyCurrency } from "./currency";

const data = modData as unknown as ModData;

const FLASK = [
  "Classe d'objet: Flacons de mana",
  "Rareté: Magique",
  "Flacon de mana gargantuesque compact du Feuillage",
  "--------",
  "Qualité: +10% (augmenté)",
  "Récupère 301 de Mana en 2 secondes",
  "--------",
  "Prérequis: Niveau 40",
  "--------",
  "Niveau de l'objet: 41",
  "--------",
  "{ Préfixe : « Compact » (Palier : 7) }",
  "48(46-50)% d'Augmentation du Montant Récupéré",
  "{ Suffixe : « du Feuillage » (Palier : 3) }",
  "Gagne 0.15 Charges par seconde",
].join("\n");

describe("French items", () => {
  const item = resolveFrench(parseItem(FLASK)!, data);

  it("reads the French header and finds the English base", () => {
    expect(item.language).toBe("fr");
    expect(item.rarity).toBe("Magic");
    expect(item.itemLevel).toBe(41);
    expect(item.quality).toBe(10);
    expect(item.baseType).toBe("Gargantuan Mana Flask");
    expect(item.baseLabel).toBe("Flacon de mana gargantuesque compact du Feuillage");
    expect(item.itemClass).toBe("Mana Flasks");
  });

  it("finds the English affixes from their texts and tiers", () => {
    expect(item.mods.map((m) => m.kind)).toEqual(["prefix", "suffix"]);
    expect(item.mods[0].lines[0]).toContain("Montant Récupéré");
    const tiers = currentModTiers(item, data);
    expect(tiers[0]?.length).toBeGreaterThanOrEqual(7);
    expect(tiers[1]?.length).toBeGreaterThanOrEqual(3);
  });

  it("applies the crafting rules like an English item", () => {
    const possible = possibleMods(item, data)!;
    expect(applyCurrency(item, possible, "regal", "normal").error).toMatch(/Rare/);
    expect(applyCurrency(item, possible, "annul", "normal").error).toBeUndefined();
  });

  it("translates mod texts to French", () => {
    const fr = data.fr!;
    expect(statKey("+(80-89) to maximum Mana")).toBe("# to maximum mana");
    expect(frenchModText("+(80-89) to maximum Mana", fr)).toBe("+(80-89) de Mana maximal");
    expect(frenchModText("Some unknown stat 5", fr)).toBe("Some unknown stat 5");
  });

  it("counts the tiers of the base copied, not of every item", () => {
    const boots = resolveFrench(
      parseItem(["Classe d'objet: Bottes", "Rareté: Rare", "Piste du phénix", "Bottes de cavalerie", "--------", "Niveau de l'objet: 80", "--------", "{ Préfixe : « X » (Palier : 1) }", "+153(147-176) au Score d'Évasion"].join("\n"))!,
      data,
    );
    expect(boots.baseType).toBe("Cavalry Boots");
    const tiers = currentModTiers(boots, data)[0];
    expect(tiers).toHaveLength(7);
    expect(tiers!.find((t) => t.name === boots.mods[0].name)?.tier).toBe(1);
  });
});
