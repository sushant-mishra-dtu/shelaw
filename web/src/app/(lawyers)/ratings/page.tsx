import type { Metadata } from "next";
import { Suspense } from "react";
import { RatingsClient } from "./RatingsClient";

export const metadata: Metadata = {
  title: "Ratings & reviews",
  description:
    "Read client reviews, rate a consultation, and watch the aggregate score update the explainable lawyer match immediately. This is legal information, not legal advice.",
};

export default function RatingsPage() {
  return (
    <Suspense
      fallback={
        <div className="container page-pad">
          <div className="skeleton skeleton-title" />
          <div className="skeleton skeleton-block" />
        </div>
      }
    >
      <RatingsClient />
    </Suspense>
  );
}
