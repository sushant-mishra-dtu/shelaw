import type { Metadata } from "next";
import { SafetyTestBench } from "@/features/safety/SafetyTestBench";

export const metadata: Metadata = { title: "Safety slice test", robots: { index: false } };

export default function SafetyTestPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 pb-28 pt-6">
      <h1 className="text-2xl font-bold">Member 5 test page</h1>
      <p className="mb-4 mt-1 text-stone-700">Checks run on this device. Nothing is sent.</p>
      <SafetyTestBench />
    </main>
  );
}
