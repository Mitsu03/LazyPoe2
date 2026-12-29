import { invoke } from "@tauri-apps/api/core";

/**
 * Where the mouse is on the screen, in the page's CSS pixels of this scale: times it, screen pixels.
 * From Windows and not from the event: its screenX isn't always in the page's pixels (it leaves
 * Windows' text size out), and a window moved by it would run ahead of the mouse.
 */
export async function cursorPoint(e: { screenX: number; screenY: number }, scale: number): Promise<{ x: number; y: number }> {
  const at = await invoke<[number, number] | null>("cursor_at").catch(() => null);
  return at ? { x: at[0] / scale, y: at[1] / scale } : { x: e.screenX, y: e.screenY };
}
