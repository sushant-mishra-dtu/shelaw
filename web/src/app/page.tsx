import Link from "next/link";

const primaryActions = [
  {
    href: "/voice",
    title: "Speak or Type Your Story",
    description: "Multilingual voice-first intake in regional languages.",
    accent: "bg-indigo-600 text-white hover:bg-indigo-700",
  },
  {
    href: "/rights",
    title: "Legal Rights Plan",
    description: "Plain-language rights grounded in PWDVA, POSH, and BNS.",
    accent: "bg-slate-900 text-white hover:bg-slate-800",
  },
  {
    href: "/emergency",
    title: "Emergency Help (181 / 112)",
    description: "One-tap helplines, Sakhi One Stop Centres, and NALSA aid.",
    accent: "bg-red-600 text-white hover:bg-red-700",
  },
  {
    href: "/safety",
    title: "Safety & Stealth Mode",
    description: "Passcode lock, calculator/notes disguise, and panic-clear.",
    accent: "bg-emerald-700 text-white hover:bg-emerald-800",
  },
];

const guides = [
  { href: "/zero-fir", title: "Zero FIR", description: "File at any police station, step by step." },
  { href: "/dir", title: "Domestic Incident Report", description: "Prepare what the Protection Officer will ask." },
  { href: "/evidence/checklist", title: "Evidence checklist", description: "What to keep, and how to keep it safely." },
  { href: "/evidence/vault", title: "Evidence vault", description: "Photos and files, encrypted on this phone." },
  { href: "/dossier", title: "Dossier PDF", description: "Put your saved answers and evidence into one file." },
  { href: "/police", title: "Find a police station", description: "Official state finders and helplines." },
  { href: "/find-lawyer", title: "Find a lawyer (demo)", description: "Top 3 matches with reasons. The advocates are made up." },
];

const testBenches = [
  { href: "/voice/test", label: "Voice Test Bench" },
  { href: "/rights/test", label: "Rights RAG Test Bench" },
  { href: "/safety/test", label: "Safety Test Bench" },
  { href: "/lawyers/test", label: "Lawyer Matching Test Bench" },
  { href: "/portal", label: "Partner Portal (Mock)" },
  { href: "/channels", label: "WhatsApp & IVR Preview" },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900">
      <div className="mx-auto max-w-2xl space-y-8">
        <header className="space-y-2 text-center">
          <h1 className="text-3xl font-bold tracking-tight">SheLaw</h1>
          <p className="text-sm text-slate-600">
            Voice of Justice — Multilingual AI legal rights assistant for Indian women.
          </p>
        </header>

        <section className="grid gap-4 sm:grid-cols-2">
          {primaryActions.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col justify-between rounded-2xl p-5 shadow-sm transition active:scale-[0.99] ${item.accent}`}
            >
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold">{item.title}</h2>
                <p className="text-sm opacity-90">{item.description}</p>
              </div>
              <span className="mt-4 text-xs font-semibold uppercase tracking-wide opacity-90">
                Open →
              </span>
            </Link>
          ))}
        </section>

        <section aria-label="What to do next" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">What to do next</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {guides.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="block min-h-12 rounded-xl border border-slate-300 p-3 transition hover:bg-slate-100">
                  <span className="block font-semibold">{item.title}</span>
                  <span className="block text-sm text-slate-600">{item.description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
            Demo &amp; Test Benches
          </h2>
          <div className="flex flex-wrap gap-2">
            {testBenches.map((bench) => (
              <Link
                key={bench.href}
                href={bench.href}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
              >
                {bench.label}
              </Link>
            ))}
          </div>
        </section>

        <footer className="text-center text-xs text-slate-500">
          This is legal information, not legal advice.
        </footer>
      </div>
    </main>
  );
}
