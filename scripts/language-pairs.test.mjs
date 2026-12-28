import { expect, it } from "vitest";
import { alignNames, itemNames, pairKeys, pluralPairs, plain, statKey, template, valueOrder } from "./language-pairs.mjs";
import { statKey as appKey } from "../src/item/french.ts";

it("makes the same key as the app, whatever the way a number or a ё is written", () => {
  for (const text of ["+(80-89) к максимуму здоровья", "+85(80-89)  к максимуму здоровья", "Осквернённые −5", "Adds 1(1-2) to 17(17-25) Lightning Damage", "10.4(9.1-13) здоровья"]) expect(statKey(text)).toBe(appKey(text));
  expect(statKey("Всё")).toBe(statKey("все"));
  expect(plain("[Resistances|Fire Resistance] and [Armour]")).toBe("Fire Resistance and Armour");
});

it("pairs names by id, without the developers' leftovers", () => {
  const released = { release_state: "released" };
  const english = { a: { name: "Ruby", ...released }, b: { name: "[DNT] Test", ...released }, c: { name: "Old", release_state: "unreleased" } };
  expect([...itemNames(english, { a: { name: "Рубин" }, b: { name: "Тест" }, c: { name: "Старый" } })]).toEqual([["Ruby", "Рубин"]]);
});

it("pairs two lists by their known names, and the others only when nothing is in doubt", () => {
  const known = (n) => ({ A: "а", D: "д" })[n];
  expect([...alignNames(["A", "B", "C", "D", "E"], ["а", "б", "в", "д", "е", "ж"], known)]).toEqual([["A", "а"], ["D", "д"], ["B", "б"], ["C", "в"]]);
});

it("keeps every English text of one local text, the first one first", () => {
  const pairs = pairKeys();
  pairs.add("Область: #", "Map: #");
  pairs.add("Область: #", "Area: #");
  expect(pairs.add("Untranslated #", "Untranslated #")).toBe(false);
  expect(pairs.result()).toMatchObject({ toEnglish: { "область: #": "map: #" }, others: { "область: #": ["area: #"] }, toLocal: { "map: #": "Область: #", "area: #": "Область: #" } });
});

it("says where the values are when a language writes them in another order", () => {
  expect(valueOrder("На {1} секунды {0}%", "{0}% for {1} seconds")).toEqual([1, 0]);
  expect(valueOrder("{0}% на {1} секунды", "{0}% for {1} seconds")).toBeUndefined();
  // Not the same fixed numbers: not the same text, so never shown.
  expect(template("5% и 10", "10% and 5")).toBeUndefined();
});

it("pairs each plural form with the English one of the same value", () => {
  const form = (string, min, max) => ({ condition: [{ min, max }], format: ["#"], string });
  const english = [{ ids: ["x"], English: [form("{0} Projectile", 1, 1), form("{0} Projectiles")] }];
  const local = [{ ids: ["x"], Russian: [form("{0} снаряд", 1, 1), form("{0} снаряда", 2, 4), form("{0} снарядов")] }];
  expect(pluralPairs(english, local, "Russian").map(([a, b]) => `${a}=${b}`)).toEqual(["# снаряд=# Projectile", "# снаряда=# Projectiles", "# снарядов=# Projectiles"]);
});
