import { describe, expect, it } from "vitest";
// @ts-expect-error Node-only source invariant test
import { readFileSync } from "node:fs";

describe("manual Wealth capture boundary", () => {
  it("has one capture site, no labels reader, file retention, loop or capture timer", () => {
    const rust = (readFileSync("src-tauri/src/wealth.rs", "utf8") as string).split("#[cfg(test)]")[0]!;
    expect(rust.match(/ocr::capture\(/g)).toHaveLength(1);
    expect(rust).not.toMatch(/labels::|std::fs|loop\s*\{|setInterval|clipboard/);
    // Nothing of ours is hidden or shown again for the read: no flash.
    expect(rust).not.toMatch(/\.hide\(|\.show\(|hide_for_capture/);
    const ui = readFileSync("src/components/WealthPanel.vue", "utf8") as string;
    expect(ui.match(/"wealth_capture"/g)).toHaveLength(1);
    expect(ui.match(/refreshNow\b/g)).toHaveLength(2); // its declaration and the button
    expect(ui).toContain('@click="refreshNow"');
    // The two buttons: neither does the other's work.
    const body = (name: string) => new RegExp(`async function ${name}\\(\\) \\{[\\s\\S]*?\\r?\\n\\}`).exec(ui)![0];
    expect(body("sendNow")).toContain("sendPlayed()");
    expect(body("sendNow")).not.toMatch(/wealth_capture|refresh\(|refreshNow/);
    expect(body("refreshNow")).not.toMatch(/sendPlayed|sendNow/);
    expect(ui.match(/sendPlayed\(/g)).toHaveLength(1);
    expect(ui.match(/sendNow\b/g)).toHaveLength(2); // its declaration and the button
    expect(rust).not.toMatch(/chat_command|SendInput/);
    const sender = (readFileSync("src-tauri/src/played.rs", "utf8") as string).split("#[cfg(test)]")[0]!;
    expect(sender.match(/chat_command::send\(/g)).toHaveLength(1);
    expect(sender).not.toMatch(/ocr::|wealth::/);
    expect(ui).not.toMatch(/setInterval|setTimeout|watch\(/);
  });
});
