import type { Metadata } from "next";
import { AskRights } from "@/features/rights/AskRights";

export const metadata: Metadata = { title: "Know your rights" };

export default function RightsPage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-6">
      <h1 className="mb-4 text-3xl font-bold">Know your rights</h1>
      <AskRights />
    </main>
  );
}
