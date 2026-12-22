import type { Metadata } from "next";
import { VoiceScreen } from "@/features/voice/VoiceScreen";

export const metadata: Metadata = { title: "Tell us what happened" };

export default function VoicePage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-6">
      <h1 className="mb-4 text-3xl font-bold">Tell us what happened</h1>
      <VoiceScreen />
    </main>
  );
}
