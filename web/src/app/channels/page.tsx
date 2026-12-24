import Link from "next/link";

const whatsappPreview = [
  { sender: "User", text: "Hi, I need help with workplace harassment." },
  {
    sender: "SheLaw Bot",
    text: "You are safe here. Reply 1 for your rights under POSH Act, 2 for anonymous evidence steps, or 9 for emergency helplines (181 / 112).",
  },
  { sender: "User", text: "1" },
  {
    sender: "SheLaw Bot",
    text: "Every workplace with 10+ employees must have an Internal Committee (IC). You can file a written complaint within 3 months of the last incident.",
  },
];

const ivrSteps = [
  { key: "Press 1", label: "Hindi / हिंदी" },
  { key: "Press 2", label: "Marathi / मराठी" },
  { key: "Press 3", label: "English" },
  { key: "Press 9", label: "Immediate Emergency Connect (181 / 112)" },
];

export default function ChannelsPage() {
  return (
    <main className="min-h-screen bg-slate-50 px-6 py-8 text-slate-900">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Upcoming Channels (Preview)</h1>
            <p className="text-sm text-slate-600">
              Feature 40 — WhatsApp Bot &amp; Toll-Free IVR Integration Stubs
            </p>
          </div>
          <Link
            href="/"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-100"
          >
            ← Back to Home
          </Link>
        </header>

        <section className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-emerald-700">WhatsApp Legal Assistant</h2>
              <p className="text-xs text-slate-500">Zero-install chat access for low-data devices</p>
            </div>
            <div className="space-y-3 rounded-xl bg-slate-50 p-4 text-sm">
              {whatsappPreview.map((msg, i) => (
                <div
                  key={i}
                  className={`rounded-lg px-3 py-2 ${
                    msg.sender === "User"
                      ? "ml-8 bg-emerald-100 text-slate-900"
                      : "mr-8 bg-white border border-slate-200 text-slate-700"
                  }`}
                >
                  <div className="text-[10px] font-semibold uppercase text-slate-400">
                    {msg.sender}
                  </div>
                  <p>{msg.text}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-indigo-700">Toll-Free Voice IVR</h2>
              <p className="text-xs text-slate-500">For basic feature phones without internet access</p>
            </div>
            <div className="space-y-2">
              {ivrSteps.map((step) => (
                <div
                  key={step.key}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm"
                >
                  <span className="font-mono font-semibold text-indigo-700">{step.key}</span>
                  <span className="text-slate-700">{step.label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <footer className="text-center text-xs text-slate-500">
          This is legal information, not legal advice. Prototype preview for Phase 3 channels.
        </footer>
      </div>
    </main>
  );
}
