import type { Metadata } from "next";
import { EvidenceChecklistScreen } from "@/features/action-guides/evidence/EvidenceChecklistScreen";

export const metadata: Metadata = { title: "Evidence checklist" };

export default function EvidenceChecklistPage() {
  return <EvidenceChecklistScreen />;
}
