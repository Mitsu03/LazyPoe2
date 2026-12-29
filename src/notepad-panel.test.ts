// @vitest-environment view
// Notepad mounted whole, the app's backend played by the test: `store` is the settings file, that the
// notes on screen change too.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { h, nextTick, ref } from "vue";

const app = vi.hoisted(() => {
  const kept = new Map<string, string>();
  const blur = new Set<() => void>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  vi.stubGlobal("window", { addEventListener: (_: string, f: () => void) => blur.add(f), removeEventListener: (_: string, f: () => void) => blur.delete(f) });
  for (const name of ["Document", "ShadowRoot"]) vi.stubGlobal(name, class {});
  return { invoke: vi.fn(), kept, blur };
});
vi.mock("@tauri-apps/api/core", () => ({ invoke: app.invoke }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
import NotepadPanel from "./components/NotepadPanel.vue";
import { click, createViewApp, ViewNode } from "./components/view-nodes";
import { noteDetails, type NoteDetails } from "./note-details";
import { applyWithNotes } from "./note-edits";
import type { Settings } from "./settings";

type Notes = Pick<Settings, "notepad" | "noteDetails">;
const note = (id: number, title: string, more: Partial<NoteDetails> = {}): NoteDetails => {
  const d = noteDetails();
  return { ...d, id, title, ...structuredClone(more), appearance: { ...d.appearance, pinned: true, ...more.appearance } };
};
const tasks = { mode: "tasks" as const, lines: [{ id: 1, text: "one", checked: false, priority: "none" as const }, { id: 2, text: "two", checked: false, priority: "none" as const }] };

let store: Notes;
/** What the window knows of it. */
const settings = ref<Notes>({ notepad: [], noteDetails: [] });
const heard = async () => { settings.value = structuredClone(store); await nextTick(); };
let refuse = false;
let hold: Promise<void> | undefined;
let close = () => {};
const focusNote = ref<{ id: number; seq: number }>();
function open() {
  const root = new ViewNode("root");
  const mounted = createViewApp({ render: () => h(NotepadPanel, { settings: settings.value as Settings, focusNote: focusNote.value, onSaved: (s: Settings) => { settings.value = s; } }) }, {});
  mounted.config.warnHandler = () => {};
  mounted.config.errorHandler = (e) => { throw e; };
  mounted.mount(root);
  close = () => { mounted.unmount(); close = () => {}; };
  return root;
}
const sent = () => app.invoke.mock.calls.filter(([c]) => c === "save_settings").map(([, a]) => a.changes);
const flush = async (ms = 0) => { await vi.advanceTimersByTimeAsync(ms); await nextTick(); };
const fire = async (node: ViewNode, event: "onInput" | "onChange", value: unknown) => { (node.props[event] as (e: object) => void)({ target: typeof value === "boolean" ? { checked: value } : { value } }); await nextTick(); };
const row = (root: ViewNode, title: string) => root.all("li").find((li) => li.props["aria-label"] === title)!;
const button = (root: ViewNode, text: string) => root.all("button").find((b) => b.text === text)!;
const titleOf = (root: ViewNode) => root.all("input").find((i) => i.props.type === "text")!;
const lineOf = (root: ViewNode, n: number) => root.all("input").filter((i) => i.props["aria-label"] === "List item")[n]!;
const said = (root: ViewNode) => root.all("p").find((p) => p.props.role === "status")!.text;
/** The text area is written through v-model. */
const write = async (root: ViewNode, text: string) => { (root.all("textarea")[0]!.props["onUpdate:modelValue"] as (v: string) => void)(text); await nextTick(); };
const submit = async (root: ViewNode) => { void (root.all("form")[0]!.props.onSubmit as (e: object) => void)({ preventDefault() {} }); await flush(); };

beforeEach(async () => {
  close();
  vi.useFakeTimers();
  app.kept.clear(); app.blur.clear();
  refuse = false; hold = undefined; focusNote.value = undefined;
  store = { notepad: ["a", "b", ""], noteDetails: [note(1, "A"), note(2, "B"), note(3, "L", tasks)] };
  await heard();
  app.invoke.mockReset();
  app.invoke.mockImplementation(async (command: string, args: { changes: object }) => {
    if (command !== "save_settings") return null;
    await hold;
    if (refuse) throw new Error("disk full");
    store = applyWithNotes(store, args.changes);
    return structuredClone(store);
  });
});
afterAll(() => { close(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Notepad and the notes on screen, one change after the other", () => {
  it("a title: the other note's place and × are kept, and only the title is sent", async () => {
    const root = open();
    // What a note's window saves, not heard of by Notepad yet.
    Object.assign(store.noteDetails[1]!.appearance, { x: 700, pinned: false });
    await fire(titleOf(row(root, "A")), "onChange", "A2"); await flush();
    expect(sent()).toEqual([{ noteEdits: { edit: [{ id: 1, title: "A2" }] } }]);
    expect(store.noteDetails[0]!.title).toBe("A2");
    expect(store.noteDetails[1]!.appearance).toMatchObject({ x: 700, pinned: false });
  });
  it("a text edited while its own note is resized, then hidden: both are kept", async () => {
    const root = open();
    await click(button(row(root, "A"), "Edit text"));
    await write(root, "a, longer");
    Object.assign(store.noteDetails[0]!.appearance, { width: 500, pinned: false });
    await submit(root);
    expect(store.notepad).toEqual(["a, longer", "b", ""]);
    expect(store.noteDetails[0]!.appearance).toMatchObject({ width: 500, pinned: false });
    expect(root.all("textarea")[0]!.props.value ?? "").toBe("");
  });
  it("a note deleted elsewhere: a change of it does nothing, the one after it isn't touched", async () => {
    const root = open();
    store.notepad.splice(0, 1); store.noteDetails.splice(0, 1);
    await click(button(row(root, "A"), "Hide screen note")); await flush();
    expect(store.noteDetails.map((d) => [d.title, d.appearance.pinned])).toEqual([["B", true], ["L", true]]);
  });
  it("the same text written twice at once: both are kept", async () => {
    const root = open();
    await click(button(row(root, "A"), "Edit text"));
    await write(root, "mine");
    store.notepad[0] = "theirs";
    await submit(root);
    expect(store.notepad).toEqual(["mine", "theirs", "b", ""]);
    expect(store.noteDetails.map((d) => [d.title, d.appearance.pinned])).toEqual([["A", true], ["A (2)", false], ["B", true], ["L", true]]);
  });
  it("a note deleted while its text is edited: it isn't brought back, the text stays for a new one", async () => {
    const root = open();
    await click(button(row(root, "A"), "Edit text"));
    await write(root, "still writing");
    store.notepad.splice(0, 1); store.noteDetails.splice(0, 1);
    await submit(root);
    expect(store.notepad).toEqual(["b", ""]);
    expect(said(root)).toContain("This note was deleted.");
    await submit(root);
    expect(store.notepad).toEqual(["b", "", "still writing"]);
    expect(new Set(store.noteDetails.map((d) => d.id)).size).toBe(3);
  });
});

describe("what is being typed", () => {
  it("stays when the settings come back meanwhile, and is saved after a pause", async () => {
    const root = open();
    await fire(lineOf(root, 0), "onInput", "one m");
    store.noteDetails[2]!.appearance.x = 300;
    await heard();
    expect(lineOf(root, 0).props.value).toBe("one m");
    await fire(lineOf(root, 0), "onInput", "one more");
    expect(sent()).toEqual([]);
    await flush(400);
    expect(store.noteDetails[2]!.lines.map((l) => l.text)).toEqual(["one more", "two"]);
    expect(store.noteDetails[2]!.appearance.x).toBe(300);
    expect(lineOf(root, 0).props.value).toBe("one more");
  });
  it("goes on while it is saved: neither replaced nor saved as two versions", async () => {
    const root = open();
    let free!: () => void;
    hold = new Promise((r) => { free = r; });
    await fire(lineOf(root, 0), "onInput", "on"); await flush(400);
    await fire(lineOf(root, 0), "onInput", "once");
    free(); await flush();
    expect(lineOf(root, 0).props.value).toBe("once");
    await flush(400);
    expect(store.noteDetails[2]!.lines.map((l) => l.text)).toEqual(["once", "two"]);
  });
  it("the same line changed elsewhere meanwhile: both are kept", async () => {
    const root = open();
    await fire(lineOf(root, 0), "onInput", "mine");
    store.noteDetails[2]!.lines[0]!.text = "theirs";
    await heard(); await flush(400);
    expect(store.noteDetails[2]!.lines.map((l) => l.text)).toEqual(["mine", "theirs", "two"]);
  });
  it("is saved when Notepad closes, and when the window is left", async () => {
    let root = open();
    await fire(lineOf(root, 0), "onInput", "closed"); await fire(titleOf(row(root, "A")), "onInput", "A closed");
    close(); await flush();
    expect([store.noteDetails[2]!.lines[0]!.text, store.noteDetails[0]!.title]).toEqual(["closed", "A closed"]);
    await heard();
    root = open();
    const size = root.all("li")[0]!.all("input").find((i) => i.props.max === 1600)!;
    await fire(size, "onInput", "5"); await flush(1000);
    // Half a number: not saved while it is typed.
    expect(store.noteDetails[0]!.appearance.width).toBe(320);
    await fire(size, "onInput", "500");
    app.blur.forEach((f) => f()); await flush();
    expect(store.noteDetails[0]!.appearance.width).toBe(500);
  });
  it("stays when it can't be saved, and is saved the next time", async () => {
    const root = open();
    refuse = true;
    await fire(titleOf(row(root, "A")), "onInput", "A2"); await flush(400);
    expect(said(root)).toContain("Could not save");
    expect(titleOf(row(root, "A")).props.value).toBe("A2");
    refuse = false;
    await fire(titleOf(row(root, "A")), "onChange", "A2"); await flush();
    expect(store.noteDetails[0]!.title).toBe("A2");
    expect(said(root)).toBe("");
  });
  it("two changes made before the first is saved are both kept", async () => {
    const root = open();
    let free!: () => void;
    hold = new Promise((r) => { free = r; });
    const list = row(root, "L");
    void click(button(list, "Add item")); void click(button(list, "Add item"));
    await fire(list.all("input").find((i) => i.props["aria-label"] === "Completed")!, "onChange", true);
    free(); await flush();
    expect(store.noteDetails[2]!.lines.map((l) => [l.text, l.checked])).toEqual([["one", true], ["two", false], ["", false], ["", false]]);
  });
});

describe("the text not saved yet", () => {
  it("is found again when Notepad opens again, until it is saved or cancelled", async () => {
    let root = open();
    await click(button(row(root, "A"), "Edit text"));
    await write(root, "half");
    // Not left, not paused.
    await fire(titleOf(root.all("form")[0]!), "onInput", "A half");
    close();
    Object.assign(store.noteDetails[0]!.appearance, { x: 640 }); await heard();
    root = open();
    expect(root.all("textarea")[0]!.props.modelValue ?? root.all("textarea")[0]!.value).toBe("half");
    expect(titleOf(root.all("form")[0]!).props.value).toBe("A half");
    await submit(root);
    expect([store.notepad[0], store.noteDetails[0]!.title, store.noteDetails[0]!.appearance.x]).toEqual(["half", "A half", 640]);
    expect(app.kept.size).toBe(0);
    await write(root, "x"); expect(app.kept.size).toBe(1);
    await click(button(root.all("form")[0]!, "Cancel")); expect(app.kept.size).toBe(0);
  });
  it("is never replaced by another note's, nor by a double-click on its own", async () => {
    const root = open();
    await click(button(row(root, "A"), "Edit text"));
    await write(root, "half");
    focusNote.value = { id: 1, seq: 1 }; await flush();
    focusNote.value = { id: 2, seq: 2 }; await flush();
    expect(said(root)).toBe("Save or cancel this text first.");
    await submit(root);
    expect(store.notepad).toEqual(["half", "b", ""]);
  });
  it("damaged on disk: Notepad opens empty", () => {
    app.kept.set("lazypoe2-note-draft", '{"text":1}');
    expect(titleOf(open().all("form")[0]!).props.value).toBe("");
  });
});
