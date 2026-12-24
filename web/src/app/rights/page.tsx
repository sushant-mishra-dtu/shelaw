import type { Metadata } from "next";
import Link from "next/link";
import { AskRights } from "@/features/rights/AskRights";

export const metadata: Metadata = { title: "Know your rights" };

const NEXT = [
  { href: "/zero-fir", label: "File a Zero FIR" },
  { href: "/dir", label: "Prepare a Domestic Incident Report" },
  { href: "/evidence/checklist", label: "Keep evidence safely" },
  { href: "/match", label: "Find a lawyer (demo, made-up advocates)" },
];

export default function RightsPage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-6">
      <h1 className="mb-4 text-3xl font-bold">Know your rights</h1>
      <AskRights />
      <nav aria-label="What to do next" className="mt-8 border-t border-stone-300 pt-4">
        <h2 className="mb-2 text-lg font-bold">What to do next</h2>
        <ul className="space-y-1">
          {NEXT.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="inline-block py-2 font-semibold text-teal-800 underline">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </main>
  );
}
