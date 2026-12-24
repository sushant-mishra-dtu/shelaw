"use client";

import Link from "next/link";
import { Avatar } from "@/features/lawyers/components/Avatar";
import { Icon, PurposeIcon, type IconName } from "@/features/lawyers/components/Icons";
import { Pill } from "@/features/lawyers/components/Pill";
import { Stars } from "@/features/lawyers/components/Stars";
import { getHealth } from "@/features/lawyers/lib/api";
import { useAsync, useTaxonomy } from "@/features/lawyers/lib/hooks";
import { DISCLAIMER } from "@/features/lawyers/lib/types";

const SCENARIOS: {
  title: string;
  note: string;
  tags: string[];
  params: Record<string, string>;
}[] = [
  {
    title: "Domestic violence & dowry",
    note: "Delhi · Hindi · “I cannot afford a lawyer”",
    tags: ["Legal aid auto-detected", "Top match 98%"],
    params: {
      q: "My husband beats me and demands dowry. I cannot afford a lawyer and want to file a complaint.",
      language: "hi",
      city: "Delhi",
      auto: "1",
    },
  },
  {
    title: "Workplace harassment (POSH)",
    note: "Mumbai · English · ICC complaint",
    tags: ["Filing", "Location widened"],
    params: {
      q: "My manager at work has been sexually harassing me. I want to file a complaint with the Internal Committee.",
      language: "en",
      city: "Mumbai",
      auto: "1",
    },
  },
  {
    title: "Cyberstalking & blackmail",
    note: "Bengaluru · Kannada · fake profile",
    tags: ["Filing", "Language widened"],
    params: {
      q: "Someone made a fake Instagram profile with morphed photos of me and is blackmailing me",
      language: "kn",
      city: "Bengaluru",
      auto: "1",
    },
  },
  {
    title: "Mediation for divorce",
    note: "Pune · Hindi · budget under ₹1,000",
    tags: ["Mediation", "Budget filter"],
    params: {
      q: "I want mediation and a mutual settlement for divorce, without going to court",
      language: "hi",
      city: "Pune",
      max_fee: "1000",
      auto: "1",
    },
  },
  {
    title: "Defend against a false case",
    note: "Delhi · Hindi · court summons",
    tags: ["Defense", "Bail & summons"],
    params: {
      q: "My husband filed a false dowry case against me and I have received court summons. I need bail and defense.",
      language: "hi",
      city: "Delhi",
      auto: "1",
    },
  },
  {
    title: "Share in father's property",
    note: "Jaipur · Hindi · inheritance",
    tags: ["Advisory", "Property"],
    params: {
      q: "My brothers are not giving me my share in my father's property",
      language: "hi",
      city: "Jaipur",
      auto: "1",
    },
  },
];

const ROLES: {
  href: string;
  icon: IconName;
  eyebrow: string;
  title: string;
  text: string;
  cta: string;
}[] = [
  {
    href: "/match",
    icon: "heart",
    eyebrow: "For survivors & clients",
    title: "Find help without the runaround",
    text: "Describe your situation in your own words, see the top 3 verified advocates with a score you can question, and share a structured summary with the one you choose (a demo: nothing is really sent) — only after you consent.",
    cta: "Start matching",
  },
  {
    href: "/portal/lawyer",
    icon: "briefcase",
    eyebrow: "For advocates",
    title: "A portal built around your practice",
    text: "Receive prioritised leads with urgency cues, manage bookings, watch escrow payments release with a transparent 12–15% commission, edit your profile live, and read every review.",
    cta: "Open the lawyer portal",
  },
  {
    href: "/ngo",
    icon: "building",
    eyebrow: "For NGO partners",
    title: "See the whole referral picture",
    text: "Track purpose mix, urgency, leads by status, bookings, escrow held, commission earned and network coverage by city and specialty. Verify advocates on the spot.",
    cta: "Open the NGO dashboard",
  },
  {
    href: "/lawyers/test",
    icon: "sparkles",
    eyebrow: "For reviewers & faculty",
    title: "Test the full slice in one click",
    text: "Run 15 live end-to-end checks across Features 20–27 — classification, filters, widening, intake, UPI failure + retry, escrow release, ratings loop and portal edits.",
    cta: "Open the test page",
  },
];

const WIDENING = [
  { code: "Location", detail: "Same state first, then anywhere in India" },
  { code: "Budget", detail: "Allow consultations up to 25% over budget" },
  { code: "Language", detail: "Drop the language filter and flag the interpreter need" },
  { code: "Pro bono", detail: "Include paid advocates if pro-bono slots are exhausted" },
  { code: "Purpose", detail: "Last resort: related practice areas who may assist" },
];

export default function HomePage() {
  const { taxonomy } = useTaxonomy();
  const { data: health } = useAsync(() => getHealth(), []);

  const stats = taxonomy?.stats;
  const weights = taxonomy?.matching_weights || {
    specialty: 35,
    purpose: 15,
    language: 15,
    location: 10,
    fee: 10,
    rating: 15,
  };
  const weightRows: { label: string; value: number; color: string }[] = [
    { label: "Specialty fit", value: weights.specialty ?? 0, color: "plum" },
    { label: "Purpose fit", value: weights.purpose ?? 0, color: "teal" },
    { label: "Language match", value: weights.language ?? 0, color: "teal" },
    { label: "Location match", value: weights.location ?? 0, color: "marigold" },
    { label: "Fee / budget fit", value: weights.fee ?? 0, color: "marigold" },
    { label: "Client rating", value: weights.rating ?? 0, color: "rose" },
  ];

  const statCards = [
    { value: stats?.verified ?? "—", label: "verified fictional advocates", icon: "verified" as IconName },
    { value: stats?.cities ?? "—", label: "cities across India", icon: "pin" as IconName },
    { value: stats?.languages ?? "—", label: "languages spoken", icon: "chat" as IconName },
    { value: health ? health.ratings.toLocaleString("en-IN") : "—", label: "seeded client reviews", icon: "star" as IconName },
  ];

  return (
    <div className="landing">
      {/* ------------------------------- Hero ------------------------------- */}
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <p className="eyebrow-pill">
              <Icon name="sparkles" size={15} />
              Lawyer matching · Features 20–27
            </p>
            <h1 className="hero-title">
              The <em>right lawyer</em>, for the moment that matters.
            </h1>
            <p className="hero-lead">
              Tell SheLaw what is happening — in English, Hindi, or Hinglish, in your own words. We
              work out what kind of help you need, filter out anyone unverified, and explain the top 3
              matches point by point.
            </p>
            <div className="hero-actions">
              <Link href="/match" className="btn btn-primary btn-lg">
                Find my top 3 matches
                <Icon name="arrow-right" size={18} />
              </Link>
              <Link href="/portal/lawyer" className="btn btn-outline btn-lg">
                <Icon name="briefcase" size={17} />
                I&apos;m a lawyer
              </Link>
            </div>
            <ul className="hero-trust">
              <li>
                <Icon name="verified" size={17} /> Only (mock) verified advocates
              </li>
              <li>
                <Icon name="heart" size={17} /> Free legal aid prioritised
              </li>
              <li>
                <Icon name="lock" size={17} /> No sign-up to match
              </li>
            </ul>
          </div>

          <div className="hero-visual" aria-label="Sample match card">
            <div className="sample-card">
              <div className="sample-card-top">
                <Pill tone="green" icon={<Icon name="check" size={13} />}>
                  Sample match · explained
                </Pill>
                <span className="sample-flag">Widened: location</span>
              </div>
              <div className="sample-lawyer">
                <Avatar name="Adv. Ayesha Khan" seed="ayesha-khan" size="lg" />
                <div className="sample-lawyer-info">
                  <strong>Adv. Ayesha Khan</strong>
                  <span>Khan &amp; Associates · Mumbai, Maharashtra</span>
                  <Stars rating={4.79} count={14} size={14} />
                </div>
                <div className="score-ring" style={{ ["--pct" as string]: 93 }}>
                  <span className="score-ring-value">93%</span>
                  <span className="score-ring-label">match</span>
                </div>
              </div>
              <div className="sample-breakdown">
                {[
                  { label: "Specialty fit", pts: "35 / 35", pct: 100, color: "plum" },
                  { label: "Purpose fit · Mediation", pts: "15 / 15", pct: 100, color: "teal" },
                  { label: "Language · Hindi", pts: "15 / 15", pct: 100, color: "teal" },
                  { label: "Location · same state", pts: "4.5 / 10", pct: 45, color: "marigold" },
                  { label: "Fee · ₹500 under budget", pts: "10 / 10", pct: 100, color: "marigold" },
                  { label: "Client rating · 4.79", pts: "13.7 / 15", pct: 92, color: "rose" },
                ].map((row) => (
                  <div className="mini-score-row" key={row.label}>
                    <span className="mini-score-label">{row.label}</span>
                    <span className="mini-score-track">
                      <span className={`mini-score-fill fill-${row.color}`} style={{ width: `${row.pct}%` }} />
                    </span>
                    <span className="mini-score-pts">{row.pts}</span>
                  </div>
                ))}
              </div>
              <div className="sample-card-foot">
                <Icon name="info" size={15} />
                Criteria you skip are left out of the score, so 93% is always out of 100.
              </div>
            </div>
            <div className="floating-note floating-note-a">
              <span className="floating-icon">
                <Icon name="heart" size={17} />
              </span>
              <div>
                <strong>Legal aid detected</strong>
                <span>“I cannot afford a lawyer” → free &amp; pro-bono only</span>
              </div>
            </div>
            <div className="floating-note floating-note-b">
              <span className="floating-icon">
                <Icon name="file" size={17} />
              </span>
              <div>
                <strong>Top 3, not a directory dump</strong>
                <span>Every point has a reason you can read</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------ Stats ------------------------------- */}
      <section className="stats-band">
        <div className="container stats-grid">
          {statCards.map((item) => (
            <div className="stat-item" key={item.label}>
              <span className="stat-icon">
                <Icon name={item.icon} size={20} />
              </span>
              <div>
                <strong className="stat-value">{item.value}</strong>
                <span className="stat-label">{item.label}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* --------------------------- How it works --------------------------- */}
      <section className="section">
        <div className="container">
          <div className="section-head">
            <p className="eyebrow">How it works</p>
            <h2 className="section-title">From a difficult story to a shortlist you can trust</h2>
            <p className="section-lead">
              Four steps, no legal jargon. You stay in control of what is shared and with whom.
            </p>
          </div>
          <div className="steps-grid">
            {[
              {
                n: "01",
                icon: "chat" as IconName,
                title: "Tell your story",
                text: "Write in any language or style. We detect up to 13 issue areas — from domestic violence and dowry to POSH, cyberstalking, property and bail — and spot cues like “I cannot afford a lawyer”.",
              },
              {
                n: "02",
                icon: "compass" as IconName,
                title: "We classify the purpose",
                text: "Advisory, mediation, filing or defense — each with a confidence score and the words that triggered it. You can override the classification if we get it wrong.",
              },
              {
                n: "03",
                icon: "scale" as IconName,
                title: "Top 3, with reasons",
                text: "Verified advocates are scored out of 100 on specialty, purpose, language, location, budget and client rating. If too few fit, filters widen step by step and every widening is labelled.",
              },
              {
                n: "04",
                icon: "whatsapp" as IconName,
                title: "Share, book, pay (mock)",
                text: "Share a structured intake summary. In this demo it goes to a made-up portal inbox and nowhere else. Book a slot and hold the fee in mock UPI escrow — released to the advocate only after the consultation is complete.",
              },
            ].map((step) => (
              <article className="step-card" key={step.n}>
                <div className="step-top">
                  <span className="step-icon">
                    <Icon name={step.icon} size={22} />
                  </span>
                  <span className="step-num">{step.n}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------------------- Scenarios ----------------------------- */}
      <section className="section section-tinted">
        <div className="container">
          <div className="section-head">
            <p className="eyebrow">Try a scenario</p>
            <h2 className="section-title">See the matching engine work on real-sounding stories</h2>
            <p className="section-lead">
              Each shortcut pre-fills the matching wizard with one of the demo scenarios from the
              feature spec. Change anything you like before running it.
            </p>
          </div>
          <div className="scenario-grid">
            {SCENARIOS.map((scenario) => {
              const query = new URLSearchParams(scenario.params).toString();
              return (
                <Link className="scenario-card" href={`/match?${query}`} key={scenario.title}>
                  <div className="scenario-head">
                    <h3>{scenario.title}</h3>
                    <span className="scenario-arrow">
                      <Icon name="arrow-right" size={18} />
                    </span>
                  </div>
                  <p className="scenario-note">{scenario.note}</p>
                  <div className="scenario-tags">
                    {scenario.tags.map((tag) => (
                      <Pill key={tag} tone="outline">
                        {tag}
                      </Pill>
                    ))}
                  </div>
                </Link>
              );
            })}
          </div>
          <div className="scenario-foot">
            <span>
              <Icon name="sparkles" size={16} /> Prefer to click through?{" "}
              <Link href="/match" className="text-link">
                Start with a blank story
              </Link>
            </span>
          </div>
        </div>
      </section>

      {/* --------------------------- Explainability -------------------------- */}
      <section className="section">
        <div className="container explain-grid">
          <div>
            <p className="eyebrow">Explainable by design</p>
            <h2 className="section-title">A score you can interrogate, not a black box</h2>
            <p className="section-lead">
              Every match shows how the 100 points were earned. If you skip language, location or
              budget, those weights are removed from the denominator — the score is always out of 100
              on the criteria that matter to you.
            </p>
            <div className="panel weights-panel">
              <div className="weights-head">
                <span>Matching weights</span>
                <span className="muted small">Total 100</span>
              </div>
              {weightRows.map((row) => (
                <div className="weight-row" key={row.label}>
                  <span className="weight-label">{row.label}</span>
                  <span className="weight-track">
                    <span className={`weight-fill fill-${row.color}`} style={{ width: `${(row.value / 35) * 100}%` }} />
                  </span>
                  <span className="weight-value">{row.value}</span>
                </div>
              ))}
              <p className="panel-note">
                <Icon name="info" size={15} /> Rating is 15% of the score, so fresh reviews change who
                appears in tomorrow&apos;s top 3.
              </p>
            </div>
          </div>
          <div>
            <p className="eyebrow">When nothing matches perfectly</p>
            <h2 className="section-title">Auto-widening that never hides what it did</h2>
            <p className="section-lead">
              Hard rules first: only verified advocates, and only those who handle the classified
              purpose. If fewer than three <em>relevant</em> advocates (35%+ specialty fit) pass every
              filter, we widen in this order and tag each affected result as “Widened”.
            </p>
            <ol className="widen-list">
              {WIDENING.map((step, index) => (
                <li key={step.code}>
                  <span className="widen-num">{index + 1}</span>
                  <div>
                    <strong>{step.code}</strong>
                    <span>{step.detail}</span>
                  </div>
                </li>
              ))}
            </ol>
            <p className="panel-note">
              <Icon name="shield" size={15} /> A generalist never pushes out a specialist: widening only
              counts advocates with meaningful specialty overlap.
            </p>
          </div>
        </div>
      </section>

      {/* ------------------------------ Roles -------------------------------- */}
      <section className="section section-tinted">
        <div className="container">
          <div className="section-head">
            <p className="eyebrow">One slice, four doors</p>
            <h2 className="section-title">Built for every side of the match</h2>
          </div>
          <div className="roles-grid">
            {ROLES.map((role) => (
              <Link href={role.href} className="role-card" key={role.href}>
                <span className="role-icon">
                  <Icon name={role.icon} size={22} />
                </span>
                <p className="role-eyebrow">{role.eyebrow}</p>
                <h3>{role.title}</h3>
                <p>{role.text}</p>
                <span className="role-cta">
                  {role.cta} <Icon name="arrow-right" size={16} />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* --------------------------- Purpose strip --------------------------- */}
      <section className="section">
        <div className="container">
          <div className="section-head">
            <p className="eyebrow">Feature 20 &amp; 21</p>
            <h2 className="section-title">Four purposes, thirteen issue areas</h2>
            <p className="section-lead">
              The classifier reads your story (including Hinglish keywords), sets a purpose with a
              confidence level, and maps every detected issue to the specialties that handle it.
            </p>
          </div>
          <div className="purpose-grid">
            {(taxonomy?.purposes || []).map((purpose) => (
              <div className={`purpose-card purpose-${purpose.id}`} key={purpose.id}>
                <span className="purpose-icon">
                  <PurposeIcon purpose={purpose.id} size={22} />
                </span>
                <div>
                  <h3>{purpose.label}</h3>
                  <p>{purpose.description}</p>
                </div>
              </div>
            ))}
          </div>
          {taxonomy && (
            <div className="chip-cloud" aria-label="Issue areas covered">
              {taxonomy.issues.map((issue) => (
                <Pill key={issue.id} tone="neutral">
                  {issue.short}
                </Pill>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ------------------------------ CTA band ------------------------------ */}
      <section className="cta-band">
        <div className="container cta-inner">
          <div>
            <h2>Not sure where to start? Tell us what happened.</h2>
            <p>
              In under a minute you will see what kind of legal help fits, which three verified
              advocates match best, and exactly why.
            </p>
          </div>
          <div className="cta-actions">
            <Link href="/match" className="btn btn-marigold btn-lg">
              Find my top 3 matches <Icon name="arrow-right" size={18} />
            </Link>
            <Link href="/lawyers/test" className="btn btn-ghost-light btn-lg">
              Run the slice tests
            </Link>
          </div>
        </div>
      </section>

      <div className="container">
        <div className="data-note">
          <Icon name="info" size={18} />
          <p>
            <strong>{DISCLAIMER}</strong> This is a student demo for Features 20–27 of the SheLaw
            feature split. All 37 advocates, firms, reviews, phone numbers and Bar Council numbers are
            fictional. UPI payments are simulated, no real money moves, and escrow is a mock ledger.
          </p>
        </div>
      </div>
    </div>
  );
}
