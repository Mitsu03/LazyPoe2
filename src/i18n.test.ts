import { describe, expect, it } from "vitest";
import { itemModText, language, modText, t, gameName } from "./i18n";

describe("French interface", () => {
  it("translates fixed texts, templates and texts built in code", () => {
    language.value = "fr";
    expect(t("Prefixes")).toBe("Préfixes");
    expect(t("{n} free", { n: 2 })).toBe("2 libre(s)");
    expect(t("Needs a Rare item.")).toBe("Demande un objet rare.");
    expect(t("No free affix: 3 prefixes and 3 suffixes at most.")).toBe("Aucun affixe libre : au plus 3 préfixes et 3 suffixes.");
    expect(t("Removes a random prefix first: the removed one's family can come back too.")).toBe(
      "Retire d'abord un préfixe aléatoire : la famille retirée peut revenir aussi.",
    );
    // Several sentences joined in code.
    expect(t("The item is full: a random modifier is removed first. Omen: adds two modifiers.")).toBe(
      "L'objet est plein : un modificateur aléatoire est d'abord retiré. Omen : ajoute deux modificateurs.",
    );
    expect(t("Something not in the dictionary.")).toBe("Something not in the dictionary.");
    expect(gameName("Exalted Orb")).toBe("Orbe exalté");
    expect(modText("+(80-89) to maximum Mana")).toBe("+(80-89) de Mana maximal");
  });

  it("keeps English as is", () => {
    language.value = "en";
    expect(t("Prefixes")).toBe("Prefixes");
    expect(t("{n} free", { n: 2 })).toBe("2 free");
    expect(gameName("Exalted Orb")).toBe("Exalted Orb");
  });
});

describe("possible mods of an item", () => {
  it("follow a French item's language even with an English interface", () => {
    language.value = "en";
    const english = "+(25-27) to Intelligence";
    expect(itemModText(english, "en")).toBe(english);
    expect(itemModText(english, "fr")).not.toBe(english);
    expect(itemModText(english, "fr")).toMatch(/Intelligence/);
  });
});
