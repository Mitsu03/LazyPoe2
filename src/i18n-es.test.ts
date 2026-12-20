import { expect, it } from "vitest";
import ts from "typescript";
import { ES } from "./i18n-es";
import spanishSource from "./i18n-es.ts?raw";
import frenchSource from "./i18n.ts?raw";

/** Keys of a dictionary as written in its source, duplicates included. */
function sourceKeys(source: string, name: string): string[] {
  const keys: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText() === name && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
      for (const p of node.initializer.properties) if (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))) keys.push(p.name.text);
    } else ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile("dictionary.ts", source, ts.ScriptTarget.Latest, true));
  return keys;
}

const source = new Set(sourceKeys(frenchSource, "FR"));
const entries = Object.entries(ES);
const sorted = (text: string, pattern: RegExp) => (text.match(pattern) ?? []).sort();
/** Entries whose Spanish text doesn't hold the same pieces as the English one. */
const differing = (pattern: RegExp) => entries.filter(([en, es]) => `${sorted(en, pattern)}` !== `${sorted(es, pattern)}`).map(([en]) => en);

it("has only keys of the source dictionary, each written once", () => {
  const keys = sourceKeys(spanishSource, "ES");
  expect(source.size).toBeGreaterThan(800);
  expect(keys.length).toBe(entries.length);
  expect(keys.filter((k) => !source.has(k))).toEqual([]);
  expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
});

it("has no empty text and keeps the spaces around a text", () => {
  expect(entries.filter(([, es]) => !es.trim()).map(([en]) => en)).toEqual([]);
  const edges = (text: string) => [/^\s*/.exec(text)![0], /\s*$/.exec(text)![0]].join("|");
  expect(entries.filter(([en, es]) => edges(en) !== edges(es)).map(([en]) => en)).toEqual([]);
});

it("keeps variables, tags, numbers, symbols and product names", () => {
  expect(differing(/\{\w+\}/g)).toEqual([]);
  expect(differing(/<\/?\w[^>]*>/g)).toEqual([]);
  expect(differing(/\d+(?:[.,]\d+)*/g)).toEqual([]);
  expect(differing(/[★⚠⛔◆◀↖↗⚙→]/gu)).toEqual([]);
  expect(differing(/LazyPoe2|Path of Exile|Path of Building|Exiled Exchange|poe\.ninja|poe2db|pathofexile\.com|POESESSID|Client\.txt|PayPal|Discord|GitHub|Windows|GGG|RePoE|\/hideout|\b(?:Ctrl|Alt|Shift|Enter|F\d+)\b/g)).toEqual([]);
});
