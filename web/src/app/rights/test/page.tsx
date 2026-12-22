import type { Metadata } from "next";
import { RightsTestBench } from "@/features/rights/RightsTestBench";

export const metadata: Metadata = { title: "Rights slice test", robots: { index: false } };

export default function RightsTestPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <h1 className="text-2xl font-bold">Member 2 test page</h1>
      <p className="mb-4 mt-1 text-stone-700">Runs against the RAG service. Use made-up stories only.</p>
      <RightsTestBench />
    </main>
  );
}
