// Formatting helpers shared across the SheLaw frontend.

export function inr(value: number): string {
  return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value)}`;
}

export function initials(name: string): string {
  const cleaned = name.replace(/^Adv\.?\s+/i, "").trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "SL";
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  return (last ? first.charAt(0) + last.charAt(0) : first.slice(0, 2)).toUpperCase();
}

export function shortName(name: string): string {
  return name.replace(/^Adv\.?\s+/i, "").trim();
}

export function titleCase(text: string): string {
  return text
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function formatSlotDate(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00`);
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

function ymd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface DayOption {
  value: string;
  weekday: string;
  day: string;
  month: string;
  label: string;
}

/** Next `count` calendar days (from tomorrow) that fall on the advocate's working days. */
export function upcomingDays(workingDays: string[], count = 8): DayOption[] {
  const out: DayOption[] = [];
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  cursor.setDate(cursor.getDate() + 1);
  for (let i = 0; i < 60 && out.length < count; i += 1) {
    const weekday = WEEKDAYS[cursor.getDay()] ?? "";
    if (!workingDays.length || workingDays.includes(weekday)) {
      out.push({
        value: ymd(cursor),
        weekday,
        day: cursor.toLocaleDateString("en-IN", { day: "numeric" }),
        month: cursor.toLocaleDateString("en-IN", { month: "short" }),
        label: cursor.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }),
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

export function todayISO(): string {
  return ymd(new Date());
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : plural || `${singular}s`}`;
}

export function ratingLabel(rating: number): string {
  const labels: Record<number, string> = {
    1: "Poor — not what I hoped for",
    2: "Below expectations",
    3: "Okay — mixed experience",
    4: "Good — would recommend",
    5: "Excellent — highly recommend",
  };
  return labels[rating] || "";
}

export function confidenceTone(label: string): "good" | "warn" | "neutral" {
  if (label === "high") return "good";
  if (label === "medium") return "warn";
  return "neutral";
}

export function formatAge(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const diff = Date.now() - then;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(iso);
}
