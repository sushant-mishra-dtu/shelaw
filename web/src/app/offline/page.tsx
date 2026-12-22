import type { Metadata } from "next";
import { OfflineScreen } from "@/features/safety/pwa/Guides";

export const metadata: Metadata = { title: "Offline" };

export default function OfflinePage() {
  return <OfflineScreen />;
}
