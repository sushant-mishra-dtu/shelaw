import type { Metadata } from "next";
import { EvidenceVaultScreen } from "@/features/action-guides/vault/EvidenceVaultScreen";

export const metadata: Metadata = { title: "Evidence vault" };

export default function EvidenceVaultPage() {
  return <EvidenceVaultScreen />;
}
