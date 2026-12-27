// @vitest-environment view
// The user's own chat commands in the options, on settings kept as the app keeps them.
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { defineComponent, h, ref, type Component } from "vue";
import { applyChanges, NO_BINDING, type Settings } from "../settings";
import { click, createViewApp, ViewNode } from "./view-nodes";

const calls = vi.hoisted(() => {
  const events: Record<string, Set<(e: object) => void>> = {};
  vi.stubGlobal("window", {
    addEventListener: (name: string, f: (e: object) => void) => (events[name] ??= new Set()).add(f),
    removeEventListener: (name: string, f: (e: object) => void) => events[name]?.delete(f),
  });
  return { invoke: vi.fn(), events };
});
vi.mock("@tauri-apps/api/core", () => ({ invoke: calls.invoke }));

const { default: CustomCommands } = await import("./CustomCommands.vue");
const { DEFAULT_SHORTCUTS } = await import("../settings");
const { MAX_COMMANDS } = await import("../chat-commands");
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((resolve) => setTimeout(resolve, 0)); };
const none = Object.fromEntries(Object.keys(DEFAULT_SHORTCUTS).map((id) => [id, NO_BINDING]));
const settings = ref<Settings>(null!);
const saved = () => settings.value.customCommands;
const key = (label: string, vk: number, modifiers: string[] = []) => ({ code: label, vk, modifiers, label: [...modifiers, label].join(" + ") }) as Settings["shortcuts"]["hideout"];

beforeAll(() => { vi.stubGlobal("document", { activeElement: null }); });
afterAll(() => { vi.unstubAllGlobals(); });
beforeEach(() => {
  settings.value = { shortcuts: DEFAULT_SHORTCUTS, altShortcuts: none, customCommands: [] } as unknown as Settings;
  calls.invoke.mockReset();
  calls.invoke.mockImplementation(async (command: string, args: any) => {
    if (command === "save_settings") settings.value = applyChanges(settings.value, args.changes);
    return JSON.parse(JSON.stringify(settings.value));
  });
});
async function mount() {
  const root = new ViewNode("root");
  const app = createViewApp(defineComponent(() => () => h(CustomCommands as Component, { settings: settings.value })));
  const problems: string[] = [];
  app.config.warnHandler = (message) => problems.push(message);
  app.config.errorHandler = (error) => problems.push(String(error));
  app.mount(root);
  await flush();
  return { root, close: () => { app.unmount(); expect(problems).toEqual([]); } };
}
const press = async (root: ViewNode, cls: string, at = 0) => { await click(root.all("button", cls)[at]!); await flush(); };
const field = (root: ViewNode, at = 0) => root.all("input", "text")[at]!;
const notes = (root: ViewNode) => root.all("p", "warning").map((p) => p.text);
/** Typed, then the field left. */
const type = async (root: ViewNode, text: string, at = 0) => {
  (field(root, at).props.onInput as (e: object) => void)({ target: { value: text } });
  (field(root, at).props.onChange as (e: object) => void)({});
  await flush();
};
const physical = async (code: string, keyCode: number, mods = {}) => {
  for (const f of calls.events.keydown!) f({ code, keyCode, key: code, preventDefault() {}, ...mods });
  await flush();
};

it("adds a command that says what it lacks, until it has its text and a key", async () => {
  const { root, close } = await mount();
  expect(root.all("li")).toHaveLength(0);
  await press(root, "add");
  expect(saved()).toEqual([{ id: 1, text: "", enabled: true, key: NO_BINDING, altKey: NO_BINDING }]);
  expect(notes(root)).toEqual(["⚠ Does nothing yet: type a command or a message.", "⚠ Does nothing yet: choose a key or a mouse button."]);
  await type(root, "/ kills");
  expect(notes(root)[0]).toContain("right after /");
  await type(root, "thanks");
  expect(notes(root)[0]).toContain("everyone may read it");
  await type(root, "/kills");
  await press(root, "key");
  await physical("F7", 0x76);
  expect(saved()[0]).toMatchObject({ text: "/kills", key: { code: "F7", vk: 0x76, label: "F7" }, altKey: NO_BINDING });
  expect(notes(root)).toEqual([]);
  close();
});

it("records a mouse button as the alternate key", async () => {
  settings.value.customCommands = [{ id: 1, text: "/kills", enabled: true, key: key("F7", 0x76), altKey: NO_BINDING }];
  const { root, close } = await mount();
  await press(root, "key", 1);
  for (const f of calls.events.mousedown!) f({ button: 3, target: { closest: () => null }, preventDefault() {} });
  await flush();
  expect(saved()[0]!.altKey.code).toBe("MouseBack");
  expect(saved()[0]!.key.code).toBe("F7");
  close();
});

it("a changed text is saved with the same key", async () => {
  settings.value.customCommands = [{ id: 1, text: "/kills", enabled: true, key: key("F7", 0x76), altKey: NO_BINDING }];
  const { root, close } = await mount();
  await type(root, "/passives");
  expect(saved()).toEqual([{ id: 1, text: "/passives", enabled: true, key: key("F7", 0x76), altKey: NO_BINDING }]);
  expect(field(root).props.value).toBe("/passives");
  close();
});

it("refuses a key already used by a shortcut or another command, and the keys pressed to send", async () => {
  settings.value.customCommands = [
    { id: 1, text: "/kills", enabled: true, key: key("F7", 0x76), altKey: NO_BINDING },
    { id: 2, text: "/exit", enabled: true, key: NO_BINDING, altKey: NO_BINDING },
  ];
  const { root, close } = await mount();
  await press(root, "key", 2);
  const message = () => root.all("p", "message").map((p) => p.text).join();
  await physical("F5", 0x74);
  expect(message()).toBe('"F5" is already used by "Go to hideout (/hideout)".');
  await physical("F7", 0x76);
  expect(message()).toBe('"F7" is already used by "/kills".');
  for (const [code, vk, mods] of [["Enter", 0x0d, {}], ["NumpadEnter", 0x0d, {}], ["KeyV", 0x56, { ctrlKey: true }]] as const) {
    await physical(code, vk, mods);
    expect(message()).toContain("presses it itself");
  }
  expect(saved()[1]!.key).toEqual(NO_BINDING);
  await physical("F8", 0x77);
  expect(saved()[1]!.key.code).toBe("F8");
  close();
});

it("turns off, and deletes only after a confirmation", async () => {
  settings.value.customCommands = [1, 2].map((id) => ({ id, text: `/c${id}`, enabled: true, key: NO_BINDING, altKey: NO_BINDING }));
  const { root, close } = await mount();
  (root.all("label", "check")[0]!.all("input")[0]!.props.onChange as () => void)();
  await flush();
  expect(saved().map((c) => c.enabled)).toEqual([false, true]);
  await press(root, "delete");
  await press(root, "cancel");
  expect(saved()).toHaveLength(2);
  await press(root, "delete");
  await press(root, "danger");
  expect(saved().map((c) => c.id)).toEqual([2]);
  close();
});

it("stops at the limit and says so", async () => {
  settings.value.customCommands = Array.from({ length: MAX_COMMANDS }, (_, i) => ({ id: i + 1, text: "/kills", enabled: false, key: NO_BINDING, altKey: NO_BINDING }));
  const { root, close } = await mount();
  expect(root.all("button", "add")[0]!.props.disabled).toBe(true);
  expect(root.text).toContain(`${MAX_COMMANDS} commands and messages at most`);
  close();
});

it("refuses a text pasted on several lines", async () => {
  settings.value.customCommands = [{ id: 1, text: "/kills", enabled: true, key: key("F7", 0x76), altKey: NO_BINDING }];
  const { root, close } = await mount();
  const paste = async (text: string) => {
    const preventDefault = vi.fn();
    (field(root).props.onPaste as (e: object) => void)({ clipboardData: { getData: () => text }, preventDefault });
    await flush();
    return preventDefault.mock.calls.length;
  };
  expect(await paste("/kills\n/exit")).toBe(1);
  expect(notes(root)).toEqual(["⚠ One key press sends one command or message: paste a single line."]);
  expect(await paste("/exit\n")).toBe(0);
  expect(notes(root)).toEqual([]);
  close();
});
