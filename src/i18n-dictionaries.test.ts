import { describe, expect, it } from "vitest";
import { ES } from "./i18n-es";
import { KO } from "./i18n-ko";
import { ZH_HANT } from "./i18n-zh-Hant";
import { RU } from "./i18n-ru";
import { dictionaryKeys } from "./i18n-keys";
import spanishSource from "./i18n-es.ts?raw";
import koreanSource from "./i18n-ko.ts?raw";
import chineseSource from "./i18n-zh-Hant.ts?raw";
import russianSource from "./i18n-ru.ts?raw";
import frenchSource from "./i18n.ts?raw";

const french = new Set(dictionaryKeys(frenchSource, "FR"));
const PLURAL = /\{(\w+)\|[^{}|]*\|[^{}|]*\|[^{}|]*\}/g;
/** Korean and Chinese write a month as a number: "12월", "12 月". */
const MONTH = /\d+월(?= \d+일)|\d+ 月(?= \d+ 日)/g;

describe.each([["ES", ES, spanishSource], ["RU", RU, russianSource], ["KO", KO, koreanSource], ["ZH_HANT", ZH_HANT, chineseSource]] as const)("the %s dictionary", (name, texts, source) => {
  const entries = Object.entries(texts);
  const sorted = (text: string, pattern: RegExp) => (text.replace(PLURAL, "").replace(MONTH, "").match(pattern) ?? []).sort();
  /** Entries whose translated text doesn't hold the same pieces as the English one. */
  const differing = (pattern: RegExp) => entries.filter(([en, text]) => `${sorted(en, pattern)}` !== `${sorted(text, pattern)}`).map(([en]) => en);

  it("has only keys of the source dictionary, each written once", () => {
    const keys = dictionaryKeys(source, name);
    expect(french.size).toBeGreaterThan(800);
    expect(keys.length).toBe(entries.length);
    expect(keys.filter((k) => !french.has(k))).toEqual([]);
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
  });

  it("has no empty text and keeps the spaces around a text", () => {
    expect(entries.filter(([, text]) => !text.trim()).map(([en]) => en)).toEqual([]);
    const edges = (side: string) => [/^\s*/.exec(side)![0], /\s*$/.exec(side)![0]].join("|");
    expect(entries.filter(([en, text]) => edges(en) !== edges(text)).map(([en]) => en)).toEqual([]);
  });

  it("keeps variables, tags, numbers, symbols and product names", () => {
    expect(differing(/\{\w+\}/g)).toEqual([]);
    expect(differing(/<\/?\w[^>]*>/g)).toEqual([]);
    expect(differing(/\d+(?:[.,]\d+)*/g)).toEqual([]);
    expect(differing(/[★⚠⛔◆◀↖↗⚙→]/gu)).toEqual([]);
    expect(differing(/LazyPoe2|Path of Exile|Path of Building|Exiled Exchange|poe\.ninja|poe2db|pathofexile\.com|POESESSID|Client\.txt|PayPal|Discord|GitHub|Windows|GGG|RePoE|\/hideout|\b(?:Ctrl|Alt|Shift|Enter(?! an?\b| account\b)|F\d+)\b/g)).toEqual([]);
  });

  it("writes a word agreeing with a number only for a value of the text, in three forms", () => {
    const wrong = entries.filter(([en, text]) => /\|/.test(text) && !/\|/.test(en) && (
      text.replace(PLURAL, "").includes("|") || [...text.matchAll(PLURAL)].some(([form, value]) => !en.includes(`{${value}}`) || /\|\||\|\}/.test(form))
    ));
    expect(wrong.map(([en]) => en)).toEqual([]);
  });
});

it("Russian texts have no Latin letter in a Russian word, and only real letters", () => {
  const mixed = Object.values(RU).filter((text) => /[А-Яа-яЁё][A-Za-z]|[A-Za-z][А-Яа-яЁё]/.test(text));
  expect(mixed).toEqual([]);
  expect(Object.values(RU).filter((text) => /[^\p{Script=Cyrillic}\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u.test(text))).toEqual([]);
});

it("Korean texts have only real letters, and no particle that would depend on a value", () => {
  expect(Object.values(KO).filter((text) => /[^\p{Script=Hangul}\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u.test(text))).toEqual([]);
  // 은/는, 이/가, 을/를, 과/와, 으로/로 follow the last sound of the word before. {side} is always 접두어, 접미어 or "… 하나".
  expect(Object.values(KO).filter((text) => /\{(?!side)\w+\}["”’]?(?:은|는|이|가|을|를|과|와|으로|로)(?![가-힣])/.test(text))).toEqual([]);
  expect(Object.values(KO).filter((text) => /[을를은는이가과와]\([가-힣]\)/.test(text))).toEqual([]);
});

it("Traditional Chinese texts have no Hangul, Cyrillic or simplified character, and punctuation as wide as the characters", () => {
  const texts = Object.values(ZH_HANT);
  expect(texts.filter((text) => /[^\p{Script=Han}\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u.test(text))).toEqual([]);
  // Common characters that only exist in the simplified script.
  expect(texts.filter((text) => /[们这来时对会说过开关见觉让还进远运连选适边图书买卖价钱货贵种类级数据显认识词语请读写单双传输复检询标签颜长闭头发问题间锁键带护伤闪电灵药宝贝额该没动启机应无]/u.test(text))).toEqual([]);
  expect(texts.filter((text) => /\p{Script=Han}[,;:?!]|[,;:?!]\p{Script=Han}/u.test(text))).toEqual([]);
});
