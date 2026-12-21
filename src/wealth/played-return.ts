/** Return route for the single manual /played request. Dismissal is terminal for that request. */
export function createPlayedReturn(pending: (on: boolean) => void, restore: () => Promise<unknown>) {
  let waiting = false;
  let generation = 0;
  return {
    begin() { generation++; waiting = true; pending(true); },
    cancel() { generation++; waiting = false; pending(false); },
    async finish() {
      if (!waiting) return;
      waiting = false;
      const current = generation;
      try { await restore(); } catch { /* The result stays in Wealth for manual reopening. */ }
      finally { if (current === generation) pending(false); }
    },
  };
}
