import { invoke } from "@tauri-apps/api/core";

/** "Copy diagnostic info": the app's report, with the version of the engine that draws the windows. */
export async function diagnosticInfo(): Promise<string> {
  const [first, ...rest] = (await invoke<string>("diagnostic_info")).split("\n");
  return [first, `Engine: ${navigator.userAgent}`, ...rest].join("\n");
}
