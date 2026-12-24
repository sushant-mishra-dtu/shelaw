// Small localStorage helpers for the mock-session parts of the demo.

import type { PurposeId } from "./types";

const PREFIX = "shelaw.m4.";

export function readLS<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeLS<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: demo still works without persistence */
  }
}

export function removeLS(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}

export const PORTAL_LAWYER_KEY = "portal.lawyer";
export const LAST_BOOKING_LAWYER_KEY = "booking.lawyer";
export const LAST_MATCH_KEY = "match.last";

export interface IntakeContext {
  leadId: string;
  lawyerId: string;
  lawyerName: string;
  clientName: string;
  contact: string;
  query: string;
  issueTags: string[];
  purpose: PurposeId;
  language: string | null;
  city: string | null;
  preferredMode: string;
  preferredTime: string;
  message: string;
  createdAt: string;
}

export function intakeKey(lawyerId: string): string {
  return `intake.${lawyerId}`;
}

export function saveIntakeContext(ctx: IntakeContext): void {
  writeLS(intakeKey(ctx.lawyerId), ctx);
}

export function readIntakeContext(lawyerId: string): IntakeContext | null {
  return readLS<IntakeContext | null>(intakeKey(lawyerId), null);
}

/** Read a URL search param safely in client components. */
export function param(searchParams: URLSearchParams, key: string): string {
  return (searchParams.get(key) || "").trim();
}
