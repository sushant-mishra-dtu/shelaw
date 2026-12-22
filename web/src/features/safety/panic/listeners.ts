type Listener = () => void | Promise<void>;
const listeners = new Set<Listener>();

/** Runs just before everything is erased. Close your databases here, or the browser may refuse to delete them. */
export function onPanic(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function notifyPanic(limitMs = 500): Promise<void> {
  const all = [...listeners].map(async (l) => l());
  await Promise.race([Promise.allSettled(all), new Promise((r) => setTimeout(r, limitMs))]);
}
