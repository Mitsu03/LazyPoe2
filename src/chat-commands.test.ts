import { expect, it } from "vitest";
import rust from "../src-tauri/src/chat_command.rs?raw";
import { MAX_COMMANDS, MAX_LENGTH, newCommand, textProblem, typesInChat } from "./chat-commands";
import { NO_BINDING, type Binding } from "./settings";

it("has the limits of the Rust side, which decides", () => {
  expect(rust).toContain(`MAX_COMMANDS: usize = ${MAX_COMMANDS};`);
  expect(rust).toContain(`MAX_LENGTH: usize = ${MAX_LENGTH};`);
});

it("says what isn't a command", () => {
  for (const text of ["/kills", " /exit ", "/invite Someone", `/${"é".repeat(MAX_LENGTH - 1)}`]) expect(textProblem(text)).toBe("");
  for (const text of ["", "  ", "/", "/ kills", "kills", "@Someone hi", "/kills\n/exit", "/kills\r", "/a\u2028b", "/a\u202eb", "/a\tb", `/${"é".repeat(MAX_LENGTH)}`]) expect(textProblem(text)).not.toBe("");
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
