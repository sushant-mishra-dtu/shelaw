/** Turns on offline support. Off in development, where stored files would hide code changes. */
export async function startWorker(lowData: boolean): Promise<void> {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
    await tellWorker(lowData);
  } catch {
    // The app still works online without it.
  }
}
export async function tellWorker(lowData: boolean): Promise<void> {
  const registration = await navigator.serviceWorker?.getRegistration();
  const worker = registration?.active ?? registration?.waiting ?? registration?.installing;
  worker?.postMessage({ type: "low-data", on: lowData });
}
