import Link from "next/link";

const stats = [
  { label: "Cases Triaged (Demo)", value: "128" },
  { label: "Active Pro-Bono Lawyers", value: "34" },
  { label: "Sakhi OSC Referrals", value: "19" },
  { label: "Avg. Match Score", value: "94%" },
];

const dashboards = [
  { href: "/portal/lawyer", title: "Lawyer portal", text: "Lead inbox, bookings and profile of any made-up advocate." },
  { href: "/ngo", title: "NGO dashboard", text: "Live totals from the lawyer matching demo." },
];

const sampleLeads = [
  { id: "SL-104", issue: "Domestic Violence (PWDVA)", lang: "Hindi", urgency: "High", status: "Matched" },
  { id: "SL-103", issue: "Workplace Harassment (POSH)", lang: "Marathi", urgency: "Medium", status: "In Review" },
  { id: "SL-102", issue: "Cyberstalking (BNS 78)", lang: "English", urgency: "High", status: "Emergency Sent" },
];

export default function PortalPage() {
  return (
    <main className="min-h-screen bg-slate-50 px-6 py-8 text-slate-900">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">SheLaw Partner Portal (Mock)</h1>
            <p className="text-sm text-slate-600">
              Admin, Lawyer &amp; NGO SaaS Dashboard — Demo View with Seed Data
            </p>
          </div>
          <Link
            href="/"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-100"
          >
            ← Back to Home
          </Link>
        </header>

        <nav aria-label="Working demo dashboards" className="grid gap-4 sm:grid-cols-2">
          {dashboards.map((d) => (
            <Link key={d.href} href={d.href} className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm hover:bg-slate-100">
              <span className="block font-semibold">{d.title} →</span>
              <span className="block text-sm text-slate-600">{d.text}</span>
            </Link>
          ))}
        </nav>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-2xl font-bold text-slate-900">{s.value}</div>
              <div className="text-xs text-slate-500">{s.label}</div>
            </div>
          ))}
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-3">
            <h2 className="text-sm font-semibold text-slate-700">Recent Anonymized Intake Summaries</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">ID</th>
                  <th className="px-5 py-3">Issue Category</th>
                  <th className="px-5 py-3">Language</th>
                  <th className="px-5 py-3">Urgency</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sampleLeads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono text-xs">{lead.id}</td>
                    <td className="px-5 py-3 font-medium">{lead.issue}</td>
                    <td className="px-5 py-3">{lead.lang}</td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          lead.urgency === "High"
                            ? "bg-red-100 text-red-700"
                            : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {lead.urgency}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{lead.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <footer className="text-center text-xs text-slate-500">
          This is legal information, not legal advice. Prototype view uses fictional seed data.
        </footer>
      </div>
    </main>
  );
}
