"use client";

import { useSyncExternalStore } from "react";
import { keyring } from "./crypto";

export type Disguise = "none" | "calculator" | "notes";
export type ExitSite = "google" | "weather" | "news";
export interface Settings {
  disguise: Disguise;
  exitSite: ExitSite;
  lowData: boolean;
}

export const SETTINGS_KEY = "app.settings";
const DEFAULTS: Settings = { disguise: "none", exitSite: "google", lowData: false };

export const EXIT_SITES: Record<ExitSite, { name: string; url: string }> = {
  google: { name: "Google", url: "https://www.google.com/" },
  weather: { name: "India weather", url: "https://mausam.imd.gov.in/" },
  news: { name: "DD News", url: "https://ddnews.gov.in/" },
};

export function readSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") as Partial<Settings>;
    return {
      disguise: saved.disguise === "calculator" || saved.disguise === "notes" ? saved.disguise : "none",
      exitSite: saved.exitSite && saved.exitSite in EXIT_SITES ? saved.exitSite : "google",
      lowData: saved.lowData === true,
    };
  } catch {
    return DEFAULTS;
  }
}

export interface SafetyState extends Settings {
  /** False while the server's HTML is still showing. */
  ready: boolean;
  hasPasscode: boolean;
  digitsOnly: boolean;
  hasBiometric: boolean;
  unlocked: boolean;
  /** The disguise has been lifted for this visit. */
  uncovered: boolean;
  /** Quick exit without a connection: the calculator covers the page until it is reloaded. */
  coveredForNow: boolean;
  /** Opened from the disguise with 181. Shows help numbers only, and the rest stays locked. */
  helpOnly: boolean;
}

const SERVER: SafetyState = { ...DEFAULTS, ready: false, hasPasscode: false, digitsOnly: false, hasBiometric: false, unlocked: false, uncovered: false, coveredForNow: false, helpOnly: false };
let uncovered = false;
let coveredForNow = false;
let helpOnly = false;
let snapshot: SafetyState | null = null;
const listeners = new Set<() => void>();

function refresh() {
  snapshot = null;
  for (const l of listeners) l();
}
keyring.watch(() => {
  uncovered = keyring.isUnlocked();
  if (uncovered) coveredForNow = helpOnly = false;
  refresh();
});

export function saveSettings(change: Partial<Settings>) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...readSettings(), ...change }));
  if (change.disguise) uncovered = true; // she is choosing it now, so do not shut her out mid-way
  refresh();
}
/** Lifts the disguise for this visit. Used only where there is no passcode to ask for. */
export function uncover() {
  uncovered = true;
  coveredForNow = helpOnly = false;
  refresh();
}
export function showHelpOnly() {
  helpOnly = true;
  refresh();
}
/** Locks when there is a passcode, and puts the disguise back. */
export function coverUp(forNow = false) {
  keyring.lock();
  uncovered = helpOnly = false;
  coveredForNow = forNow;
  refresh();
}

export function safetyState(): SafetyState {
  snapshot ??= {
    ...readSettings(),
    ready: true,
    hasPasscode: keyring.hasPasscode(),
    digitsOnly: keyring.hasDigitsOnly(),
    hasBiometric: keyring.hasBiometric(),
    unlocked: keyring.isUnlocked(),
    uncovered,
    coveredForNow,
    helpOnly,
  };
  return snapshot;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", refresh);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", refresh);
  };
}
export const useSafety = () => useSyncExternalStore(subscribe, safetyState, () => SERVER);
/** For tests, and after a wipe that stays on the page. */
export const refreshSafety = refresh;
