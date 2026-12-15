/** Payload of the "item-copy" event emitted by the Rust backend after Alt+V. */
export type ItemCopyEvent = { status: "copied"; text: string; trade?: "panel" | "site" } | { status: "failed"; error: string };
