import { afterEach, expect, it, vi } from "vitest";
import { copyNotepadText } from "./notepad";
afterEach(() => vi.unstubAllGlobals());
it("copies literal regex and free text without interpreting or reading the clipboard", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  for (const text of ['  /hideout  ', String.raw`"toto titi tata "ex" \d+\s`, 'é漢字🙂\tend ', 'line1\r\nline2']) {
    await copyNotepadText(text);
    expect(writeText).toHaveBeenLastCalledWith(text);
  }
});
it("propagates copy failure so the interface can report it", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
  await expect(copyNotepadText("text")).rejects.toThrow("denied");
});
