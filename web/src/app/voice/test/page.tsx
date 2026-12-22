import type { Metadata } from "next";
import { VoiceTestBench } from "@/features/voice/VoiceTestBench";

export const metadata: Metadata = { title: "Voice slice test", robots: { index: false } };

export default function VoiceTestPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="text-2xl font-bold">Member 1 test page</h1>
      <p className="mb-4 mt-1 text-stone-700">Runs against the voice service. Use made-up stories only.</p>
      <VoiceTestBench />
    </main>
  );
}
