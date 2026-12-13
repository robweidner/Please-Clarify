// Keep one read in flight and remember whether anything changed while it ran.
export function coalesceWorkspaceRefresh(signal: AbortSignal, read: () => Promise<void>) {
  let running = false;
  let trailing = false;
  return async function refresh(): Promise<void> {
    if (signal.aborted) return;
    if (running) {
      trailing = true;
      return;
    }
    running = true;
    try {
      do {
        trailing = false;
        await read();
      } while (trailing && !signal.aborted);
    } finally {
      running = false;
    }
  };
}
