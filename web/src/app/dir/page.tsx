import type { Metadata } from "next";
import { DirDraftScreen } from "@/features/action-guides/dir/DirDraftScreen";

export const metadata: Metadata = { title: "Domestic Incident Report preparation" };

export default function DirPage() {
  return <DirDraftScreen />;
}
