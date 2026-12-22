"use client";

import { useSyncExternalStore } from "react";

interface InstallEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}
let waiting: InstallEvent | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Holds the browser's install offer until she presses our button, after she has picked a name and icon. */
export function catchInstallOffer(): () => void {
  const offer = (e: Event) => {
    e.preventDefault();
    waiting = e as InstallEvent;
    changed();
  };
  const done = () => {
    waiting = null;
    changed();
  };
  window.addEventListener("beforeinstallprompt", offer);
  window.addEventListener("appinstalled", done);
  return () => {
    window.removeEventListener("beforeinstallprompt", offer);
    window.removeEventListener("appinstalled", done);
  };
}
export async function install(): Promise<void> {
  const event = waiting;
  waiting = null;
  changed();
  await event?.prompt();
}
export const useCanInstall = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => waiting !== null,
    () => false,
  );
