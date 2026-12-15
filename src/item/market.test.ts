import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import { parseItem } from "./parser";
import type { ModData } from "./possible-mods";
import { exchangeUrl, marketName } from "./market";
import rareGloves from "./fixtures/rare-gloves.txt?raw";

const data = modData as unknown as ModData;
const stackable = (itemClass: string, rarity: string, name: string, stack = "2/10") =>
  parseItem(`Item Class: ${itemClass}\nRarity: ${rarity}\n${name}\n--------\nStack Size: ${stack}\n--------\nSome text.`)!;

describe("market items", () => {
  it("knows currency, essences, soul cores, fragments and liquid emotions by name", () => {
    for (const [cls, rarity, name] of [
      ["Stackable Currency", "Currency", "Lesser Essence of Sorcery"],
      ["Stackable Currency", "Currency", "Liquid Disgust"],
      ["Socketable", "Currency", "Soul Core of Opiloti"],
      ["Trial Coins", "Normal", "Victorious Fate"],
      ["Stackable Currency", "Currency", "Divine Orb"],
    ]) {
      expect(marketName(stackable(cls, rarity, name), data)).toBe(name);
    }
  });

  it("reads the stack size", () => {
    expect(stackable("Stackable Currency", "Currency", "Divine Orb", "1,234/5000").stackSize).toBe(1234);
  });

  it("leaves equipment to the price check", () => {
    expect(marketName(parseItem(rareGloves)!, data)).toBeUndefined();
  });

  it("opens the exchange in the league", () => {
    const url = exchangeUrl("Liquid Disgust", data, "Standard")!;
    expect(url.startsWith("https://www.pathofexile.com/trade2/exchange/poe2/Standard?q=")).toBe(true);
    expect(JSON.parse(decodeURIComponent(url.split("?q=")[1]))).toEqual({ exchange: { status: { option: "online" }, want: ["liquid-disgust"] } });
  });
});
