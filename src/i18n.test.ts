import { describe, expect, it, vi } from "vitest";
import { applyLanguage, itemModText, language, modText, t, gameName } from "./i18n";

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

describe("Spanish interface", () => {
  it("translates the interface, and keeps the game's names in English", () => {
    language.value = "es";
    expect(t("Prefixes")).toBe("Prefijos");
    expect(t("{n} free", { n: 2 })).toBe("2 libre(s)");
    expect(t("No free affix: 3 prefixes and 3 suffixes at most.")).toBe("No hay afijos libres: como máximo 3 prefijos y 3 sufijos.");
    expect(t("Removes a random prefix first: the removed one's family can come back too.")).toContain("un prefijo aleatorio");
    expect(t("Something not in the dictionary.")).toBe("Something not in the dictionary.");
    expect(gameName("Exalted Orb")).toBe("Exalted Orb");
    expect(modText("+(80-89) to maximum Mana")).toBe("+(80-89) to maximum Mana");
    expect(itemModText("+(25-27) to Intelligence", "fr")).not.toBe("+(25-27) to Intelligence");
    language.value = "en";
  });

  it("is only used when chosen: a Spanish Windows stays in English", () => {
    const dom = globalThis as { document?: unknown };
    const before = dom.document;
    dom.document = { documentElement: {} };
    vi.stubGlobal("navigator", { language: "es-ES" });
    const after = (setting: Parameters<typeof applyLanguage>[0]) => (applyLanguage(setting), language.value);
    expect([after("auto"), after(undefined), after("es"), after("fr"), after("en")]).toEqual(["en", "en", "es", "fr", "en"]);
    vi.stubGlobal("navigator", { language: "fr-FR" });
    expect(after("auto")).toBe("fr");
    vi.unstubAllGlobals();
    dom.document = before;
    language.value = "en";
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
