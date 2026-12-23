import type { Metadata } from "next";
import { PoliceFinderScreen } from "@/features/action-guides/police/PoliceFinderScreen";

export const metadata: Metadata = { title: "Find a police station" };

export default function PolicePage() {
  return <PoliceFinderScreen />;
}
