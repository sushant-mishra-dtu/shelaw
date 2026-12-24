import type { Metadata } from "next";
import { Suspense } from "react";
import { MatchWizard } from "./MatchWizard";

export const metadata: Metadata = {
  title: "Find a lawyer",
  description:
    "Describe your situation and get the top 3 verified lawyer matches with an explainable score, purpose classification and optional filters. This is legal information, not legal advice.",
};

export default function MatchPage() {
  return (
    <Suspense
      fallback={
        <div className="container page-pad">
          <div className="skeleton skeleton-title" />
          <div className="skeleton skeleton-block" />
        </div>
      }
    >
      <MatchWizard />
    </Suspense>
  );
}
