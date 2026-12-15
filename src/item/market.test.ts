import { describe, expect, it } from "vitest";
import modData from "../data/mod-data.json";
import { parseItem } from "./parser";
import type { ModData } from "./possible-mods";
import { exchangeOffers, exchangeQuery, exchangeUrl, marketName } from "./market";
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
    expect(JSON.parse(decodeURIComponent(url.split("?q=")[1]))).toEqual({
      exchange: { status: { option: "online" }, have: ["exalted", "divine", "chaos"], want: ["liquid-disgust"] },
    });
  });
});

describe("exchange sellers", () => {
  it("asks for Instant Buyout sellers when the price check is set to it", () => {
    expect(exchangeQuery("breach-splinter", "securable")).toMatchObject({
      query: { status: { option: "securable" }, want: ["breach-splinter"] },
      sort: { have: "asc" },
    });
  });

  it("reads each offer: price for one, stock, seller", () => {
    const answer = {
      total: 562,
      result: {
        a: {
          id: "a",
          listing: {
            indexed: "2026-12-15T08:39:01+00:00",
            account: { name: "Soulheal#6397", lastCharacterName: "No_sleep_again" },
            offers: [{ exchange: { currency: "exalted", amount: 3 }, item: { currency: "breach-splinter", amount: 10, stock: 61 } }],
          },
        },
      },
    };
    expect(exchangeOffers(answer)).toEqual([
      {
        id: "a-0", price: 0.3, currency: "exalted", pay: 3, get: 10, stock: 61,
        seller: "No_sleep_again", account: "Soulheal#6397", indexed: "2026-12-15T08:39:01+00:00", hideoutToken: undefined,
      },
    ]);
  });
});
