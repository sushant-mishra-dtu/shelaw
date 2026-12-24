import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingClient } from "./BookingClient";

export const metadata: Metadata = {
  title: "Book a consultation",
  description:
    "Book a consultation with a verified advocate, pay into mock UPI escrow, and release the fee only after the consultation is completed. This is legal information, not legal advice.",
};

export default function BookingPage() {
  return (
    <Suspense
      fallback={
        <div className="container page-pad">
          <div className="skeleton skeleton-title" />
          <div className="skeleton skeleton-block" />
        </div>
      }
    >
      <BookingClient />
    </Suspense>
  );
}
