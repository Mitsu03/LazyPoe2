// The user's own chat commands (Options → Chat commands). What can be sent is decided when the key is
// pressed, by chat_command.rs; the same rules here only say what is missing.
import { NO_BINDING, type Binding, type ChatCommand } from "./settings";

/** Same as chat_command.rs. */
export const MAX_COMMANDS = 20;
export const MAX_LENGTH = 100;

/** A translation key: written here, translated where it is shown. */
const say = (text: string) => text;

/** Line breaks (a second message) and characters that aren't seen: `checked` in chat_command.rs. */
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/;

/** Why this text can't be sent, or "" when it can. */
export function textProblem(text: string): string {
  if (UNSEEN.test(text)) return say("One command, on one line: type it again.");
  const command = text.replace(/^ +| +$/g, "");
  if (!command) return say("Does nothing yet: type its command.");
  if (!/^\/\S/.test(command)) return say("Does nothing: a command starts with / and its name, such as /kills.");
  if ([...command].length > MAX_LENGTH) return say("Does nothing: a command has {n} characters at most.");
  return "";
}

/** The keys LazyPoe2 presses to send a command (Enter, Ctrl + V): `presses_itself` in chat_command.rs. */
export const pressedToSend = (b: Binding) => b.vk === 0x0d || (b.vk === 0x56 && b.modifiers.includes("Ctrl"));
export const SENDING_KEY = say("{key} can't start a chat command: LazyPoe2 presses it itself to send the command. Pick another key.");

/** A key that types something: taken from the game's chat too, while the game is in front. */
export const typesInChat = (b: Binding) => !!b.code && !b.code.startsWith("Mouse") && !/^F\d+$/.test(b.code) && !b.modifiers.some((m) => m !== "Shift");

/** A new command: on, but it does nothing before it has its text and a key. */
export const newCommand = (list: ChatCommand[]): ChatCommand => ({
  id: Math.max(0, ...list.map((c) => c.id)) + 1,
  text: "",
  enabled: true,
  key: NO_BINDING,
  altKey: NO_BINDING,
});
