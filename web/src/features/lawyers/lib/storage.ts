// What the pages pass to each other: the chosen advocate, and the intake she just shared.
// It stays in this tab's memory and is never written to the phone, so a reload, "Leave now" or closing the tab forgets it.

import type { PurposeId } from "./types";

const memory = new Map<string, unknown>();

export function recall<T>(key: string, fallback: T): T {
  // On the server this map would be shared by everyone, so it is only used in the browser.
  if (typeof window === "undefined" || !memory.has(key)) return fallback;
  return memory.get(key) as T;
}

export function remember<T>(key: string, value: T): void {
  if (typeof window !== "undefined") memory.set(key, value);
}

export function forget(key: string): void {
  memory.delete(key);
}

export function forgetAll(): void {
  memory.clear();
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
  remember(intakeKey(ctx.lawyerId), ctx);
}

export function readIntakeContext(lawyerId: string): IntakeContext | null {
  return recall<IntakeContext | null>(intakeKey(lawyerId), null);
}

/** Read a URL search param safely in client components. */
export function param(searchParams: URLSearchParams, key: string): string {
  return (searchParams.get(key) || "").trim();
}
