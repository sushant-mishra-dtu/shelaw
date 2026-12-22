import type { Metadata } from "next";
import { EmergencyScreen } from "@/features/safety/civic/Emergency";

export const metadata: Metadata = { title: "Help" };

export default function EmergencyPage() {
  return <EmergencyScreen />;
}
