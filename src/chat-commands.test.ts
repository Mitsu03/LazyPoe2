import { expect, it } from "vitest";
import rust from "../src-tauri/src/chat_command.rs?raw";
import { MAX_COMMANDS, MAX_LENGTH, newCommand, publicNote, textProblem, typesInChat } from "./chat-commands";
import { NO_BINDING, type Binding } from "./settings";

it("has the limits of the Rust side, which decides", () => {
  expect(rust).toContain(`MAX_COMMANDS: usize = ${MAX_COMMANDS};`);
  expect(rust).toContain(`MAX_LENGTH: usize = ${MAX_LENGTH};`);
});

it("says what can't be sent", () => {
  for (const text of ["/kills", " /exit ", "/invite Someone", "thanks", "%hello / all", "@Someone hi", "Спасибо!", `/${"é".repeat(MAX_LENGTH - 1)}`]) expect(textProblem(text)).toBe("");
  for (const text of ["", "  ", "\u00a0", "/", "/ kills", "thanks\nbye", "\u200b", "a\u200eb", "a\ufeffb", "é".repeat(MAX_LENGTH + 1), "/kills\n/exit", "/kills\r", "/a\u2028b", "/a\u202eb", "/a\tb", `/${"é".repeat(MAX_LENGTH)}`]) expect(textProblem(text)).not.toBe("");
});

it("warns when everyone may read it", () => {
  for (const text of ["/kills", "%hi", "&hi", "@Someone hi", "", "/ kills"]) expect(publicNote(text), text).toBe("");
  expect(publicNote("kills")).toContain("not a command");
  for (const text of ["#hi", " $hi"]) expect(publicNote(text), text).toContain("public");
});

it("gives each new command its own number", () => {
  const first = newCommand([]);
  expect([first.id, newCommand([{ ...first, id: 7 }, first]).id]).toEqual([1, 8]);
});

it("warns only for the keys that type in the chat", () => {
  const key = (code: string, modifiers: Binding["modifiers"] = []): Binding => ({ code, vk: 1, modifiers, label: code });
  expect([key("KeyK"), key("KeyK", ["Shift"]), key("Numpad1"), key("Space")].every(typesInChat)).toBe(true);
  expect([key("KeyK", ["Alt"]), key("F7"), key("F13"), key("MouseBack"), NO_BINDING].some(typesInChat)).toBe(false);
});
