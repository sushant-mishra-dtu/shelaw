import type { Metadata } from "next";
import { DossierScreen } from "@/features/action-guides/dossier/DossierScreen";

export const metadata: Metadata = { title: "Prepare a dossier PDF" };

export default function DossierPage() {
  return <DossierScreen />;
}
