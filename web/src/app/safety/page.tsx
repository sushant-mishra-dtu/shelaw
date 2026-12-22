import type { Metadata } from "next";
import { SafetyScreen } from "@/features/safety/SafetyScreen";

export const metadata: Metadata = { title: "Safety" };

export default function SafetyPage() {
  return <SafetyScreen />;
}
