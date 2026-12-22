// LazyPoe2 0.3.35 removed the travel to a seller's hideout, and the trade-site login it used: nothing
// may bring them back, in the interface or in Rust. The user's own /hideout shortcut, Send /played
// and the links that open the trade site in the browser stay allowed.

import { describe, expect, it } from "vitest";
import buildRs from "../src-tauri/build.rs?raw";
import libRs from "../src-tauri/src/lib.rs?raw";
import { ES } from "./i18n-es";
import frenchSource from "./i18n.ts?raw";
import { dictionaryKeys } from "./i18n-keys";
import { exchangeOffers } from "./item/market";
import { isOwnAccount, toListing } from "./item/trade-listing";

type Files = Record<string, string>;
const UI = import.meta.glob(["./**/*.vue", "./**/*.ts", "!./**/*.test.ts", "!./i18n*.ts", "!./whats-new.ts"], { query: "?raw", import: "default", eager: true }) as Files;
const RUST = import.meta.glob("../src-tauri/src/**/*.rs", { query: "?raw", import: "default", eager: true }) as Files;
const CAPABILITIES = import.meta.glob("../src-tauri/capabilities/*.json", { query: "?raw", import: "default", eager: true }) as Files;

/** What the code does: comments say what was removed, and Rust's own tests hold old files. */
const code = (source: string) => source.split("#[cfg(test)]\nmod ")[0]!.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const strip = (files: Files) => Object.fromEntries(Object.entries(files).map(([file, source]) => [file, code(source.replace(/\r/g, ""))]));
const ui = strip(UI);
const rust = strip(RUST);
/** "file: match" for each match. */
const found = (files: Files, pattern: RegExp) => Object.entries(files).flatMap(([file, source]) => [...source.matchAll(pattern)].map((m) => `${file}: ${m[1] ?? m[0]}`));

/** The ticket of a listing, the command, and the ways to be logged in to the site. */
const TRAVEL = /hideout[_-]?token|trade[_-]?travel|travel[_-]?to|visit[_-]?(?:seller|hideout)|seller[_-]?hideout/gi;
const LOGIN = /poesessid|trade[_-]?login(?!\.bin)|cookie(?:_store|_provider|s?\()|header::COOKIE|["'](?:set-)?cookie["']|bearer_auth|header::AUTHORIZATION|["']authorization["']/gi;

describe("nothing sends the player to a seller's hideout", () => {
  it("reads both sides of the app", () => {
    expect(Object.keys(ui).length).toBeGreaterThan(80);
    expect(Object.keys(rust).length).toBeGreaterThan(20);
    expect(Object.keys(CAPABILITIES)).toHaveLength(4);
  });

  it("no travel ticket, command or trade-site login in the interface, in Rust or in the permissions", () => {
    for (const files of [ui, rust, CAPABILITIES, { "build.rs": code(buildRs) }]) {
      expect(found(files, TRAVEL)).toEqual([]);
      expect(found(files, LOGIN)).toEqual([]);
    }
    const commands = /generate_handler!\[([^\]]*)\]/.exec(libRs)![1]!.split(",").map((c) => c.trim().replace(/^.*::/, "")).filter(Boolean);
    expect(commands).toContain("trade_search");
    expect(commands.filter((c) => /travel|hideout|whisper|login|session|token/i.test(c))).toEqual([]);
  });

  it("the login file of older versions is only deleted", () => {
    expect(found(rust, /trade-login[\w.]*/g)).toEqual(["../src-tauri/src/trade_session.rs: trade-login.bin", "../src-tauri/src/trade_session.rs: trade-login.bin.tmp"]);
    expect(rust["../src-tauri/src/trade_session.rs"]).not.toMatch(/fs::(?:read|write)\b|File::|read_to_string/);
  });

  it("the trade site's API is only asked for searches, listings and exchange offers", () => {
    // Travelling is one more request of this API: "whisper", with the listing's ticket.
    expect(found(rust, /pathofexile\.com[^"\s]*/g)).toEqual(["../src-tauri/src/trade.rs: pathofexile.com/api/trade2"]);
    expect(found(rust, /\{API\}\/(\w+)/g).filter((f) => f.includes("/trade.rs"))).toEqual(["search", "exchange", "fetch"].map((e) => `../src-tauri/src/trade.rs: ${e}`));
    expect(found(ui, /pathofexile\.com\/api[^"'`\s]*/g)).toEqual([]);
  });

  it("the game's chat only gets /hideout, the player's own, and /played", () => {
    expect(found(rust, /chat_command::send\(([^)]*)\)/g).sort()).toEqual(['../src-tauri/src/hotkeys.rs: "/hideout"', "../src-tauri/src/played.rs: COMMAND"]);
    expect(rust["../src-tauri/src/played.rs"]).toContain('const COMMAND: &str = "/played";');
    // "/hideout Name" would be somebody else's.
    expect(found(rust, /"(\/hideout[^"]*)"/g)).toEqual(["../src-tauri/src/hotkeys.rs: /hideout"]);
  });

  it("no text offers it, in the three languages", () => {
    const texts = [...dictionaryKeys(frenchSource, "FR"), ...Object.values(ES)];
    expect(texts.length).toBeGreaterThan(3000);
    expect(texts.filter((text) => /travel|seller's hideout|viaj[ae]|guarida del vendedor|POESESSID/i.test(text))).toEqual([]);
    expect(frenchSource).not.toMatch(/repaire (?:du|d'un) vendeur|hideout (?:du|d'un) vendeur|POESESSID/i);
  });
});

describe("the trade works without a login", () => {
  const TICKET = "ticket-of-the-trade-site";
  it("a ticket in an answer isn't kept", () => {
    const listing = toListing({ id: "a", listing: { hideout_token: TICKET, price: { amount: 1, currency: "divine" }, account: { name: "Seller#1" } }, item: { typeLine: "Gold Ring" } }, true);
    expect(listing).toMatchObject({ amount: 1, account: "Seller#1", instant: true });
    const offers = exchangeOffers({ result: { a: { id: "a", listing: { hideout_token: TICKET, account: { name: "Seller#1" }, offers: [{ exchange: { currency: "exalted", amount: 5 }, item: { currency: "divine", amount: 1, stock: 2, hideout_token: TICKET } }] } } } });
    expect(offers).toHaveLength(1);
    expect(JSON.stringify([listing, offers])).not.toContain(TICKET);
  });

  it("the account name typed by hand hides the player's own listings, with or without its number", () => {
    for (const own of ["Me#1234", " me#1234 ", "Me", "ME"]) expect(isOwnAccount("Me#1234", own), own).toBe(true);
    for (const own of ["Me#9999", "Other", "M", "", "  ", undefined]) expect(isOwnAccount("Me#1234", own), String(own)).toBe(false);
  });
});
