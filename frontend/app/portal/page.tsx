import type { Metadata } from "next";
import { Suspense } from "react";
import { PortalClient } from "./PortalClient";

export const metadata: Metadata = {
  title: "Lawyer portal",
  description:
    "Demo lawyer portal for SheLaw: lead inbox with urgency cues, bookings and mock escrow earnings, live profile editing and client reviews. This is legal information, not legal advice.",
};

export default function PortalPage() {
  return (
    <Suspense
      fallback={
        <div className="container page-pad">
          <div className="skeleton skeleton-title" />
          <div className="skeleton skeleton-block" />
        </div>
      }
    >
      <PortalClient />
    </Suspense>
  );
}
