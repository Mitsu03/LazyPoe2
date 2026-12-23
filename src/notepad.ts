/** Only an explicit Copy action writes text. No parsing, trimming or clipboard reads. */
export async function copyNotepadText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}
