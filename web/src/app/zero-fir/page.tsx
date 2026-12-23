import type { Metadata } from "next";
import { ZeroFirGuideScreen } from "@/features/action-guides/zero-fir/ZeroFirGuideScreen";

export const metadata: Metadata = { title: "Zero FIR" };

export default function ZeroFirPage() {
  return <ZeroFirGuideScreen />;
}
