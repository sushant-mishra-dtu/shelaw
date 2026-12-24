import type { ReactNode } from "react";

export type PillTone = "plum" | "teal" | "marigold" | "green" | "rose" | "neutral" | "outline" | "ink";

export function Pill({
  tone = "neutral",
  children,
  icon,
  className = "",
  title,
}: {
  tone?: PillTone;
  children: ReactNode;
  icon?: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span className={`pill pill-${tone} ${className}`.trim()} title={title}>
      {icon}
      {children}
    </span>
  );
}

export function toneForStatus(status: string): PillTone {
  switch (status) {
    case "new":
    case "pending_payment":
    case "unpaid":
      return "marigold";
    case "contacted":
    case "confirmed":
    case "escrow_held":
      return "teal";
    case "accepted":
    case "completed":
    case "released":
    case "success":
      return "green";
    case "declined":
    case "cancelled":
    case "failed":
    case "refunded":
      return "rose";
    case "consulted":
    case "not_required":
      return "plum";
    default:
      return "neutral";
  }
}

export function toneForUrgency(urgency: string): PillTone {
  if (urgency === "high") return "rose";
  if (urgency === "medium") return "marigold";
  return "neutral";
}

export function titleForStatus(status: string): string {
  const map: Record<string, string> = {
    new: "New",
    contacted: "Contacted",
    accepted: "Accepted",
    declined: "Declined",
    consulted: "Consulted",
    closed: "Closed",
    pending_payment: "Awaiting payment",
    confirmed: "Confirmed",
    completed: "Completed",
    cancelled: "Cancelled",
    unpaid: "Unpaid",
    failed: "Failed",
    escrow_held: "In escrow",
    released: "Released",
    refunded: "Refunded",
    not_required: "No payment needed",
  };
  return map[status] || status;
}
