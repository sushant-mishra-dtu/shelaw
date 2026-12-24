"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { DisclaimerNote } from "@/components/DisclaimerNote";
import { Icon, type IconName } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { Pill, type PillTone } from "@/components/Pill";
import {
  ApiError,
  cancelBooking,
  classifyNeed,
  completeBooking,
  createBooking,
  createIntake,
  createRating,
  getAdminOverview,
  getHealth,
  getIntake,
  getLawyer,
  getPortalLeads,
  getPortalOverview,
  getTaxonomy,
  listLawyers,
  matchLawyers,
  payBooking,
  resetDemo,
  updateLawyer,
  verifyLawyer,
} from "@/lib/api";
import { errorMessage } from "@/lib/hooks";
import { DISCLAIMER } from "@/lib/types";
import type { BreakdownItem, Lawyer, ModeId } from "@/lib/types";

// ---------------------------------------------------------------------------
// Check plumbing
// ---------------------------------------------------------------------------

type CheckStatus = "pending" | "running" | "pass" | "fail";

interface CheckDef {
  id: string;
  feature: string;
  tone: PillTone;
  title: string;
  description: string;
}

interface CheckResult extends CheckDef {
  status: CheckStatus;
  detail: string;
  ms: number;
  data?: unknown;
}

interface CheckOutput {
  detail: string;
  data?: unknown;
}

interface SharedState {
  leadId?: string;
  kavyaCompletedBookingId?: string;
}

const CHECKS: CheckDef[] = [
  {
    id: "health",
    feature: "Setup",
    tone: "neutral",
    title: "API is up and the fictional roster is seeded",
    description: "GET /health returns ok, 37 fictional advocates and the seeded review count.",
  },
  {
    id: "taxonomy",
    feature: "F21 · Taxonomy",
    tone: "teal",
    title: "Purpose, specialty, issue and filter taxonomy is complete",
    description:
      "4 purposes, 13 specialties, 13 issue areas, 13 languages, 16 cities, 6 weights that total 100, and the legal-information disclaimer.",
  },
  {
    id: "purpose",
    feature: "F20 · Purpose",
    tone: "plum",
    title: "Classifier separates advisory, mediation, filing and defense",
    description:
      "Four differently worded stories, plus an explicit purpose override that must win, and a legal-aid cue check.",
  },
  {
    id: "issues",
    feature: "F21 · Taxonomy",
    tone: "teal",
    title: "Issue detection maps to weighted specialties",
    description:
      "A domestic violence + dowry story should detect both issues, cite the trigger words, and rank Domestic Violence advocacy as the core specialty.",
  },
  {
    id: "legalaid",
    feature: "F23 · Matching",
    tone: "plum",
    title: "Legal aid is detected and the top 3 scores are explainable",
    description:
      "“I cannot afford a lawyer” turns into a ₹0 budget; every breakdown must add up to the score, every result must be verified, and the top match should be free for the client.",
  },
  {
    id: "widen",
    feature: "F22 · Filters",
    tone: "marigold",
    title: "Strict pool of 1 widens in order and labels every result",
    description:
      "Divorce mediation in Pune in Hindi under ₹1,000 has a single strict match. Auto-widening should relax location only, keep mediation as a hard filter, and tag each widened result.",
  },
  {
    id: "location",
    feature: "F22 · Filters",
    tone: "marigold",
    title: "Thin city coverage widens location for a POSH complaint",
    description:
      "A Mumbai workplace harassment complaint should widen to the same state then anywhere in India, and expose the widening trail step by step.",
  },
  {
    id: "profile",
    feature: "F24 · Intake",
    tone: "teal",
    title: "Public profile returns reviews and fictional contact links",
    description:
      "GET /lawyers/{id} must return the lawyer, rating summary, reviews, derived language/specialty labels, a wa.me link and a tel: link built from the fictional number.",
  },
  {
    id: "intake",
    feature: "F24 · Intake",
    tone: "teal",
    title: "Intake needs consent, builds a summary and lands in the portal inbox",
    description:
      "Without consent the API must refuse with 400. With consent it creates a lead, a WhatsApp-ready structured summary, a wa.me deep link and a tel: link, visible to the advocate.",
  },
  {
    id: "booking",
    feature: "F27 · Booking",
    tone: "green",
    title: "Booking, failed UPI retry, 15% commission and escrow release",
    description:
      "₹1,200 consultation with Kavya Reddy: ₹180 commission, ₹1,020 payout. A simulated UPI failure stays retryable; success holds the fee in escrow; completing releases it.",
  },
  {
    id: "free",
    feature: "F27 · Booking",
    tone: "green",
    title: "Free legal-aid booking needs no payment and paid cancellations refund",
    description:
      "A ₹0 booking with Zoya Sheikh confirms immediately (no payment, 0% commission); paying it is rejected. A paid booking that is cancelled before completion is refunded from escrow.",
  },
  {
    id: "ratings",
    feature: "F25 · Ratings",
    tone: "rose",
    title: "A new review updates aggregates and changes the match score immediately",
    description:
      "Run a strict Telugu + Hyderabad POSH match before and after rating the completed booking. The rating component (15%) and total score must move, and a second rating of the same booking must fail with 409.",
  },
  {
    id: "editor",
    feature: "F26 · Portal",
    tone: "marigold",
    title: "Portal profile edits go live in matching (and are restored)",
    description:
      "Add Kannada to Priya Nair's profile, confirm she now appears in a strict Kannada + Kochi cyberstalking match, then restore her original languages.",
  },
  {
    id: "negative",
    feature: "Guardrails",
    tone: "neutral",
    title: "Bad input is rejected with clear 4xx errors",
    description:
      "Unknown city 422, missing consent 400, malformed UPI ID 422, unknown booking 404 and an out-of-range star rating 422. Temporary records are cleaned up.",
  },
  {
    id: "ngo",
    feature: "F26 · Portal",
    tone: "plum",
    title: "NGO overview totals reflect live activity and verification hides advocates",
    description:
      "Admin KPIs must include the lead, bookings, released earnings and commission created above. Unverifying an advocate must hide them from the directory and matcher until re-verified.",
  },
];

function pendingResults(): Record<string, CheckResult> {
  const out: Record<string, CheckResult> = {};
  for (const def of CHECKS) {
    out[def.id] = { ...def, status: "pending", detail: "", ms: 0 };
  }
  return out;
}

function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function sumPoints(breakdown: BreakdownItem[]): number {
  return breakdown.reduce((sum, item) => sum + (item.active ? item.points : 0), 0);
}

function near(a: number, b: number, tolerance = 0.02): boolean {
  return Math.abs(a - b) <= tolerance;
}

function fmtInr(value: number): string {
  return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value)}`;
}

function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Next calendar date (from tomorrow) on which the advocate works. */
function nextWorkingDay(workingDays: string[]): string {
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  cursor.setDate(cursor.getDate() + 1);
  for (let i = 0; i < 45; i += 1) {
    if (!workingDays.length || workingDays.includes(WEEKDAYS[cursor.getDay()])) return isoDate(cursor);
    cursor.setDate(cursor.getDate() + 1);
  }
  return isoDate(cursor);
}

async function expectApiError(fn: () => Promise<unknown>, expectedStatus: number): Promise<string> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof ApiError) {
      ensure(
        err.status === expectedStatus,
        `Expected HTTP ${expectedStatus} but received HTTP ${err.status} (${err.message}).`,
      );
      return err.message;
    }
    throw err;
  }
  throw new Error(`Expected HTTP ${expectedStatus}, but the request unexpectedly succeeded.`);
}

function firstMode(lawyer: Lawyer, preferred: ModeId[] = []): ModeId {
  for (const mode of preferred) {
    if (lawyer.consultation_modes.includes(mode)) return mode;
  }
  return lawyer.consultation_modes[0];
}

// ---------------------------------------------------------------------------
// Check implementations — each makes real HTTP calls through /api/py → FastAPI
// ---------------------------------------------------------------------------

const IMPLEMENTATIONS: Record<string, (shared: SharedState) => Promise<CheckOutput>> = {
  async health() {
    const health = await getHealth();
    ensure(health.status === "ok", `Expected status ok, got ${health.status}.`);
    ensure(health.lawyers === 37, `Expected 37 seeded lawyers, got ${health.lawyers}.`);
    ensure(health.ratings >= 300, `Expected at least 300 seeded ratings, got ${health.ratings}.`);
    ensure(health.disclaimer === DISCLAIMER, "Disclaimer text is missing from /health.");
    return {
      detail: `API healthy · ${health.lawyers} fictional advocates · ${health.ratings} seeded reviews · disclaimer present · ${health.database}`,
      data: health,
    };
  },

  async taxonomy() {
    const t = await getTaxonomy();
    ensure(t.purposes.length === 4, `Expected 4 purposes, got ${t.purposes.length}.`);
    ensure(t.specialties.length === 13, `Expected 13 specialties, got ${t.specialties.length}.`);
    ensure(t.issues.length === 13, `Expected 13 issue areas, got ${t.issues.length}.`);
    ensure(t.languages.length === 13, `Expected 13 languages, got ${t.languages.length}.`);
    ensure(t.cities.length === 16, `Expected 16 cities, got ${t.cities.length}.`);
    const weights = t.matching_weights;
    const keys = ["specialty", "purpose", "language", "location", "fee", "rating"];
    const total = keys.reduce((sum, key) => sum + (weights[key] || 0), 0);
    ensure(total === 100, `Matching weights should total 100, got ${total}.`);
    ensure(weights.specialty === 35 && weights.rating === 15, "Expected specialty 35 and rating 15 in weights.");
    ensure(t.disclaimer === DISCLAIMER, "Taxonomy disclaimer does not match.");
    ensure(t.stats?.lawyers === 37, "Taxonomy stats should report 37 advocates.");
    return {
      detail: `${t.purposes.length} purposes · ${t.specialties.length} specialties · ${t.issues.length} issues · ${t.languages.length} languages · ${t.cities.length} cities · weights ${keys.map((k) => weights[k]).join("/")} = ${total}`,
      data: {
        purposes: t.purposes.map((p) => p.label),
        specialties: t.specialties.map((s) => s.label),
        issues: t.issues.map((i) => i.label),
        matching_weights: weights,
        stats: t.stats,
      },
    };
  },

  async purpose() {
    const cases: { label: string; query: string; expected: string }[] = [
      {
        label: "property share (no purpose words → issue default)",
        query: "My brothers are not giving me my share in my father's property",
        expected: "advisory",
      },
      {
        label: "mediation for divorce",
        query: "I want mediation and a mutual settlement for divorce, without going to court",
        expected: "mediation",
      },
      {
        label: "POSH complaint",
        query: "I want to file a complaint with the Internal Committee about sexual harassment",
        expected: "filing",
      },
      {
        label: "summons and bail",
        query: "I have received court summons in a false dowry case and need bail",
        expected: "defense",
      },
    ];
    const outputs = [];
    for (const item of cases) {
      const res = await classifyNeed({ query: item.query });
      ensure(
        res.classification.purpose === item.expected,
        `“${item.label}” should classify as ${item.expected}, got ${res.classification.purpose}.`,
      );
      ensure(res.classification.confidence > 0 && res.classification.confidence <= 1, "Confidence must be between 0 and 1.");
      ensure(res.classification.signals.length > 0, "Classification should list at least one signal.");
      outputs.push({
        case: item.label,
        expected: item.expected,
        classified: res.classification.purpose,
        confidence: `${Math.round(res.classification.confidence * 100)}% (${res.classification.confidence_label})`,
        source: res.classification.source,
        signals: res.classification.signals.map((s) => s.phrase).slice(0, 5),
      });
    }

    const override = await classifyNeed({ query: cases[0].query, purpose: "defense" });
    ensure(override.classification.purpose === "defense", "Explicit purpose override should win.");
    ensure(override.classification.source === "explicit", "Override should report source=explicit.");

    const aid = await classifyNeed({
      query: "My husband beats me and demands dowry. I cannot afford a lawyer and want to file a complaint.",
    });
    ensure(aid.legal_aid.legal_aid === true, "Legal-aid cue “cannot afford a lawyer” was not detected.");
    ensure(aid.legal_aid.signals.length > 0, "Legal-aid signals should be listed.");

    return {
      detail: `4/4 purposes classified (${outputs.map((o) => `${o.classified} ${o.confidence.split(" ")[0]}`).join(", ")}) · explicit override → defense · legal-aid cue detected (“${aid.legal_aid.signals[0]}”)`,
      data: { cases: outputs, override: { purpose: override.classification.purpose, source: override.classification.source }, legal_aid: aid.legal_aid },
    };
  },

  async issues() {
    const res = await classifyNeed({
      query: "My husband beats me and my in-laws demand dowry. I cannot afford a lawyer.",
    });
    const tags = res.issue_detection.tags;
    ensure(tags.includes("domestic_violence"), `Expected domestic_violence in tags, got ${tags.join(", ")}.`);
    ensure(tags.includes("dowry_harassment"), `Expected dowry_harassment in tags, got ${tags.join(", ")}.`);
    ensure(res.specialty_map.basis === "issues", "Specialty map should be driven by detected issues.");
    const perIssueOk = res.specialty_map.per_issue.every((item) => item.specialties.length > 0);
    ensure(perIssueOk, "Every detected issue should map to at least one specialty.");
    const top = Object.entries(res.specialty_map.normalized).sort((a, b) => b[1] - a[1]);
    ensure(top.length > 0, "Normalized specialty weights are empty.");
    ensure(top[0][0] === "domestic_violence", `Expected domestic_violence as top specialty, got ${top[0][0]}.`);
    ensure(top[0][1] >= 0.3, `Top specialty weight looks too low: ${top[0][1]}.`);
    const dvDetected = res.issue_detection.detected.find((item) => item.tag === "domestic_violence");
    ensure((dvDetected?.matched_keywords.length || 0) > 0, "Detected issue should cite matched keywords.");
    const topLabels = top.slice(0, 3).map(([id, weight]) => {
      const info = res.specialty_map.per_issue.flatMap((item) => item.specialties).find((spec) => spec.id === id);
      return `${info?.short || id} ${Math.round(weight * 100)}%`;
    });
    return {
      detail: `Detected ${tags.length} issues (${res.issue_detection.detected.map((d) => d.short).join(", ")}) · top specialties: ${topLabels.join(" → ")}`,
      data: {
        tags,
        detected: res.issue_detection.detected,
        per_issue: res.specialty_map.per_issue,
        normalized: res.specialty_map.normalized,
      },
    };
  },

  async legalaid() {
    const res = await matchLawyers({
      query: "My husband beats me and demands dowry. I cannot afford a lawyer and want to file a complaint.",
      language: "hi",
      city: "Delhi",
      limit: 3,
    });
    ensure(res.classification.purpose === "filing", `Expected purpose filing, got ${res.classification.purpose}.`);
    ensure(res.legal_aid.legal_aid === true, "Legal aid was not detected from “cannot afford”.");
    ensure(res.filters_applied.max_fee === 0, `Expected max_fee 0, got ${res.filters_applied.max_fee}.`);
    ensure(res.filters_applied.max_fee_implied_by_legal_aid === true, "Budget should be implied by legal aid.");
    ensure(res.results.length === 3, `Expected 3 matches, got ${res.results.length}.`);
    ensure(res.results.every((lw) => lw.verified), "Every result must be a verified advocate.");
    ensure(res.results.every((lw) => lw.language_names.includes("Hindi")), "Every result should speak Hindi.");
    ensure(
      res.results.every((lw) => lw.accepts_pro_bono || lw.consultation_fee === 0),
      "Every legal-aid result should be free or accept pro bono.",
    );

    const scoresOk = res.results.every((lw) => near(sumPoints(lw.match.breakdown), lw.match.score, 0.2));
    const worstGap = Math.max(...res.results.map((lw) => Math.abs(sumPoints(lw.match.breakdown) - lw.match.score)));
    ensure(scoresOk, `Breakdown points do not add up to the score (largest gap ${worstGap.toFixed(2)}).`);
    const reasonsOk = res.results.every((lw) => lw.match.breakdown.every((b) => b.detail.length > 0) && lw.match.reasons.length >= 2);
    ensure(reasonsOk, "Every result needs breakdown details and at least two reasons.");
    const ranksOk = res.results.every((lw, index) => lw.match.rank === index + 1);
    ensure(ranksOk, "Ranks should be 1, 2, 3 in order.");
    const sortedOk = res.results.every((lw, index) => index === 0 || lw.match.score <= res.results[index - 1].match.score);
    ensure(sortedOk, "Results should be sorted by descending score.");

    const top = res.results[0];
    ensure(top.id === "ananya-sharma", `Expected Adv. Ananya Sharma as top match, got ${top.name} (${top.id}).`);
    ensure(top.match.score >= 95, `Expected top score ≥ 95, got ${top.match.score}.`);

    return {
      detail: `Legal aid → ₹0 budget · top 3: ${res.results.map((lw) => `${lw.name.replace("Adv. ", "")} ${lw.match.score.toFixed(1)}%`).join(", ")} · breakdowns sum to score (max gap ${worstGap.toFixed(2)}) · pool ${res.strict_pool_size} → ${res.pool_size} via ${res.relaxations.map((r) => r.code).join(" → ") || "no widening"}`,
      data: {
        classification: res.classification.purpose,
        legal_aid: res.legal_aid,
        filters_applied: res.filters_applied,
        strict_pool_size: res.strict_pool_size,
        pool_size: res.pool_size,
        relaxations: res.relaxations,
        results: res.results.map((lw) => ({
          id: lw.id,
          name: lw.name,
          score: lw.match.score,
          fee: lw.consultation_fee,
          accepts_pro_bono: lw.accepts_pro_bono,
          relaxed_filters: lw.match.relaxed_filters,
          breakdown: lw.match.breakdown.map((b) => ({ key: b.key, points: b.points, max_points: b.max_points, active: b.active, detail: b.detail })),
          reasons: lw.match.reasons,
        })),
      },
    };
  },

  async widen() {
    const res = await matchLawyers({
      query: "I want mediation and a mutual settlement for divorce, without going to court",
      language: "hi",
      city: "Pune",
      max_fee: 1000,
      limit: 3,
    });
    ensure(res.classification.purpose === "mediation", `Expected purpose mediation, got ${res.classification.purpose}.`);
    ensure(res.strict_pool_size === 1, `Expected a strict pool of 1, got ${res.strict_pool_size}.`);
    ensure(res.results.length === 3, `Expected 3 widened matches, got ${res.results.length}.`);
    const codes = res.relaxations.map((step) => step.code);
    ensure(codes.includes("location_state"), "Widening should start with location_state.");
    ensure(!codes.includes("language"), "Language should not be relaxed when Hindi matches exist.");
    ensure(!codes.includes("purpose"), "Purpose must stay a hard filter while mediation advocates exist.");
    ensure(!codes.includes("fee_slack"), "Fee should not be relaxed when matches are within budget.");
    ensure(res.results.every((lw) => lw.services.includes("mediation")), "Every result must offer mediation.");
    ensure(res.results.every((lw) => lw.consultation_fee <= 1000), "Every result should stay within the ₹1,000 budget.");
    const top = res.results[0];
    ensure(top.id === "swati-kulkarni", `Expected Swati Kulkarni as top match, got ${top.name}.`);
    ensure(top.match.relaxed_filters.length === 0, "The strict match should not carry a widened tag.");
    const widened = res.results.filter((lw) => lw.match.relaxed_filters.length > 0);
    ensure(widened.length >= 1, "Expected at least one result tagged as widened.");
    ensure(
      widened.every((lw) => lw.match.relaxed_filters.every((code) => codes.includes(code))),
      "Result relaxed_filters should come from the reported relaxation trail.",
    );
    ensure(
      res.relaxations.every((step) => step.detail.length > 10),
      "Each relaxation step should explain what changed.",
    );
    return {
      detail: `Strict pool ${res.strict_pool_size} → ${res.pool_size} via ${codes.join(" → ")} · top 3: ${res.results.map((lw) => `${lw.name.replace("Adv. ", "")} ${lw.match.score.toFixed(1)}%${lw.match.relaxed_filters.length ? " (widened)" : ""}`).join(", ")} · all offer mediation and cost ≤ ₹1,000`,
      data: {
        strict_pool_size: res.strict_pool_size,
        pool_size: res.pool_size,
        relaxations: res.relaxations,
        results: res.results.map((lw) => ({
          id: lw.id,
          city: lw.city,
          score: lw.match.score,
          fee: lw.consultation_fee,
          services: lw.services,
          relaxed_filters: lw.match.relaxed_filters,
        })),
      },
    };
  },

  async location() {
    const res = await matchLawyers({
      query: "My manager at work has been sexually harassing me. I want to file a complaint with the Internal Committee.",
      language: "en",
      city: "Mumbai",
      limit: 3,
    });
    ensure(res.classification.purpose === "filing", `Expected purpose filing, got ${res.classification.purpose}.`);
    const codes = res.relaxations.map((step) => step.code);
    ensure(codes.includes("location_state"), "Mumbai widening should include location_state.");
    ensure(codes.includes("location_any"), "Mumbai widening should then include location_any.");
    ensure(res.strict_pool_size < 3, `Expected fewer than 3 strict Mumbai matches, got ${res.strict_pool_size}.`);
    ensure(res.results.length === 3, `Expected 3 results after widening, got ${res.results.length}.`);
    ensure(res.results.every((lw) => lw.verified), "Every result must be verified.");
    ensure(res.results.every((lw) => lw.language_names.includes("English")), "Every result should speak English.");
    const top = res.results[0];
    ensure(top.id === "ritu-bansal", `Expected Ritu Bansal as top match, got ${top.name}.`);
    ensure(top.match.relaxed_filters.includes("location_state"), "Top result should be tagged location_state.");
    ensure(top.match.relaxed_filters.includes("location_any"), "Top result should be tagged location_any.");
    ensure(!codes.includes("purpose"), "Purpose should remain a hard filter for POSH filing matches.");
    return {
      detail: `Mumbai strict pool ${res.strict_pool_size} → ${res.pool_size} via ${codes.join(" → ")} · top 3: ${res.results.map((lw) => `${lw.name.replace("Adv. ", "")} (${lw.city}) ${lw.match.score.toFixed(1)}%`).join(", ")}`,
      data: {
        classification: res.classification.purpose,
        strict_pool_size: res.strict_pool_size,
        pool_size: res.pool_size,
        relaxations: res.relaxations,
        results: res.results.map((lw) => ({
          id: lw.id,
          city: lw.city,
          state: lw.state,
          score: lw.match.score,
          relaxed_filters: lw.match.relaxed_filters,
        })),
      },
    };
  },

  async profile() {
    const data = await getLawyer("ananya-sharma");
    const lw = data.lawyer;
    ensure(lw.verified === true, "Ananya Sharma should be verified in the seeded roster.");
    ensure(lw.phone_display === "+91 90001 00002", `Unexpected display phone: ${lw.phone_display}.`);
    ensure(lw.whatsapp_url === "https://wa.me/919000100002", `Unexpected WhatsApp URL: ${lw.whatsapp_url}.`);
    ensure(lw.call_url === "tel:+919000100002", `Unexpected call URL: ${lw.call_url}.`);
    ensure(lw.language_names.includes("Hindi") && lw.specialty_labels.length >= 2, "Derived language/specialty labels are missing.");
    ensure(data.reviews.length >= 5, `Expected seeded reviews to be returned, got ${data.reviews.length}.`);
    ensure(data.rating_summary.count === lw.rating_count, "Rating summary count should equal the lawyer's rating_count.");
    ensure(near(data.rating_summary.avg, lw.rating_avg, 0.011), "Rating summary average should match the lawyer's rating_avg.");
    ensure(data.rating_loop_note.length > 20, "rating_loop_note should explain how reviews feed matching.");
    return {
      detail: `${lw.name} · ${lw.rating_count} reviews · ${lw.rating_avg.toFixed(2)}★ · ${data.reviews.length} latest returned · phone ${lw.phone_display} · ${lw.whatsapp_url} · ${lw.call_url}`,
      data: {
        lawyer: {
          id: lw.id,
          name: lw.name,
          verified: lw.verified,
          phone_display: lw.phone_display,
          whatsapp_url: lw.whatsapp_url,
          call_url: lw.call_url,
          language_names: lw.language_names,
          specialty_labels: lw.specialty_labels,
          rating_avg: lw.rating_avg,
          rating_count: lw.rating_count,
        },
        rating_summary: data.rating_summary,
        reviews_returned: data.reviews.length,
        rating_loop_note: data.rating_loop_note,
      },
    };
  },

  async intake(shared) {
    const refused = await expectApiError(
      () =>
        createIntake("ananya-sharma", {
          query: "My husband beats me and demands dowry. I cannot afford a lawyer.",
          consent: false,
        }),
      400,
    );
    ensure(refused.toLowerCase().includes("consent"), `Expected a consent error, got “${refused}”.`);

    const intake = await createIntake("ananya-sharma", {
      client_name: "Meera (test page)",
      contact: "+91 98XXXXXX10",
      query: "My husband beats me and demands dowry. I cannot afford a lawyer. I want to file a complaint.",
      issue_tags: ["domestic_violence", "dowry_harassment"],
      purpose: "filing",
      language: "hi",
      city: "Delhi",
      urgency: "high",
      preferred_mode: "whatsapp",
      preferred_time: "Weekdays after 6 pm",
      message: "Please call before visiting. I can share documents on WhatsApp.",
      consent: true,
    });
    const lead = intake.lead;
    shared.leadId = lead.id;
    ensure(lead.id.startsWith("LEAD-"), `Unexpected lead id ${lead.id}.`);
    ensure(lead.lawyer_id === "ananya-sharma", "Lead should belong to Ananya Sharma.");
    ensure(lead.status === "new", `New lead should have status new, got ${lead.status}.`);
    ensure(lead.urgency === "high", `Urgency should be high, got ${lead.urgency}.`);
    ensure(lead.summary_text.includes(lead.id), "Summary should include its reference.");
    ensure(lead.summary_text.toLowerCase().includes("not legal advice"), "Summary should carry the legal-information disclaimer.");
    ensure(lead.summary_text.includes("Urgency: High"), "Summary should include the high urgency line.");
    ensure(lead.summary_text.includes("Meera (test page)"), "Summary should include the client name.");
    ensure(
      intake.contact_links.whatsapp.startsWith("https://wa.me/919000100002?text="),
      "WhatsApp link should target the fictional number with the summary as text.",
    );
    ensure(intake.contact_links.whatsapp.includes(encodeURIComponent("CASE INTAKE SUMMARY")), "WhatsApp deep link should carry the encoded summary.");
    ensure(intake.contact_links.call === "tel:+919000100002", "Call link should be a tel: link to the fictional number.");
    ensure(intake.contact_links.summary_preview === lead.summary_text, "Summary preview should match the stored summary.");

    const fetched = await getIntake(lead.id);
    ensure(fetched.lead.id === lead.id && fetched.lead.summary_text === lead.summary_text, "GET /intakes/{id} should return the same lead.");

    const inbox = await getPortalLeads("ananya-sharma");
    ensure(inbox.items.some((item) => item.id === lead.id), "Lead should appear in Ananya Sharma's portal inbox.");

    return {
      detail: `Consent=false → 400 · ${lead.id} created for Ananya Sharma (new, high urgency) · summary ${lead.summary_text.length} chars incl. disclaimer · wa.me link carries encoded summary · tel:+919000100002 · visible in portal inbox (${inbox.total} leads)`,
      data: {
        refused_without_consent: refused,
        lead: {
          id: lead.id,
          lawyer_id: lead.lawyer_id,
          status: lead.status,
          urgency: lead.urgency,
          purpose: lead.purpose,
          issue_labels: lead.issue_labels,
          summary_text: lead.summary_text,
          whatsapp_url: lead.whatsapp_url,
          call_url: lead.call_url,
        },
        contact_links: intake.contact_links,
        inbox_total: inbox.total,
      },
    };
  },

  async booking(shared) {
    const profile = await getLawyer("kavya-reddy");
    const lawyer = profile.lawyer;
    ensure(lawyer.consultation_fee === 1200, `Expected Kavya Reddy's fee to be ₹1,200, got ₹${lawyer.consultation_fee}.`);
    ensure(lawyer.consultation_modes.includes("video"), "Kavya Reddy should offer video consultations.");
    const slotDate = nextWorkingDay(lawyer.working_days);
    const created = await createBooking({
      lawyer_id: "kavya-reddy",
      slot_date: slotDate,
      slot_time: lawyer.slots[0],
      mode: "video",
      purpose: "filing",
      notes: "Automated test-page booking: POSH filing consultation.",
    });
    const booking = created.booking;
    ensure(created.payment_required === true, "A paid consultation should require payment.");
    ensure(booking.status === "pending_payment" && booking.payment_status === "unpaid", "New paid booking should be pending_payment/unpaid.");
    ensure(booking.fee === 1200, `Expected fee 1200, got ${booking.fee}.`);
    ensure(booking.commission_percent === 15, `Expected 15% commission, got ${booking.commission_percent}%.`);
    ensure(booking.commission_amount === 180, `Expected commission ₹180, got ₹${booking.commission_amount}.`);
    ensure(booking.lawyer_payout === 1020, `Expected payout ₹1,020, got ₹${booking.lawyer_payout}.`);

    // 1) Simulated failure must stay retryable and hold nothing in escrow.
    const failed = await payBooking(booking.id, { upi_id: "priya@okhdfcbank", simulate_failure: true });
    ensure(failed.status === "failed", `Expected failed payment status, got ${failed.status}.`);
    ensure(failed.payment.status === "failed" && failed.payment.txn_ref === "", "Failed attempt should be recorded with no transaction reference.");
    ensure(failed.booking.status === "pending_payment" && failed.booking.payment_status === "failed", "Failed payment should leave the booking payable.");

    // 2) Retry succeeds and moves the fee into escrow.
    const paid = await payBooking(booking.id, { upi_id: "priya@okhdfcbank" });
    ensure(paid.status === "success", `Expected success on retry, got ${paid.status}.`);
    ensure(paid.booking.status === "confirmed" && paid.booking.payment_status === "escrow_held", "Paid booking should be confirmed with escrow_held.");
    ensure(paid.receipt?.amount_paid === 1200 && paid.receipt?.held_in_escrow === 1200, "Receipt should show ₹1,200 held in escrow.");
    ensure(paid.receipt?.platform_commission_on_release === 180 && paid.receipt?.advocate_payout_on_release === 1020, "Receipt should show ₹180 commission and ₹1,020 payout.");
    ensure((paid.receipt?.txn_ref || "").startsWith("SLUPI"), "Receipt should include a mock UPI transaction reference.");

    // 3) Paying twice must be rejected.
    const doublePay = await expectApiError(() => payBooking(booking.id, { upi_id: "priya@okhdfcbank" }), 409);

    const beforeComplete = await getPortalOverview("kavya-reddy");
    ensure(beforeComplete.stats.escrow_held_gross >= 1200, "Escrow held should include the new ₹1,200 booking.");
    ensure(
      beforeComplete.bookings.some((b) => b.id === booking.id && b.payment_status === "escrow_held"),
      "Portal bookings should list the booking as held in escrow.",
    );

    // 4) Completing the consultation releases escrow net of commission.
    const completed = await completeBooking(booking.id);
    shared.kavyaCompletedBookingId = booking.id;
    ensure(completed.booking.status === "completed", `Expected completed status, got ${completed.booking.status}.`);
    ensure(completed.booking.payment_status === "released", `Expected released payment status, got ${completed.booking.payment_status}.`);
    ensure(completed.escrow_release !== null, "escrow_release summary should be present.");
    ensure(completed.escrow_release?.gross_fee === 1200, "Escrow release should report gross fee ₹1,200.");
    ensure(completed.escrow_release?.platform_commission === 180, "Escrow release should report commission ₹180.");
    ensure(completed.escrow_release?.advocate_payout === 1020, "Escrow release should report payout ₹1,020.");
    ensure(completed.escrow_release?.commission_percent === 15, "Escrow release should report 15% commission.");

    const afterComplete = await getPortalOverview("kavya-reddy");
    ensure(
      afterComplete.stats.released_earnings === beforeComplete.stats.released_earnings + 1020,
      `Released earnings should rise by ₹1,020 (was ${beforeComplete.stats.released_earnings}, now ${afterComplete.stats.released_earnings}).`,
    );
    ensure(
      afterComplete.stats.platform_commission_paid === beforeComplete.stats.platform_commission_paid + 180,
      "Platform commission paid should rise by ₹180.",
    );
    ensure(
      afterComplete.stats.escrow_held_gross === beforeComplete.stats.escrow_held_gross - 1200,
      "Escrow held should fall by ₹1,200 after release.",
    );

    return {
      detail: `Booking ${booking.id} · ₹1,200 → 15% commission ${fmtInr(180)} · payout ${fmtInr(1020)} · simulated failure stayed retryable · retry → escrow_held (${paid.receipt?.txn_ref}) · double pay → 409 · completed → escrow released, portal earnings +${fmtInr(1020)} and commission +${fmtInr(180)}`,
      data: {
        booking_id: booking.id,
        slot: `${booking.slot_date} ${booking.slot_time}`,
        mode: booking.mode,
        fee: booking.fee,
        commission_percent: booking.commission_percent,
        commission_amount: booking.commission_amount,
        lawyer_payout: booking.lawyer_payout,
        failed_attempt: { status: failed.status, payment_status: failed.booking.payment_status, txn_ref: failed.payment.txn_ref },
        paid: { status: paid.status, booking_status: paid.booking.status, payment_status: paid.booking.payment_status, receipt: paid.receipt },
        duplicate_pay_error: doublePay,
        completion: { message: completed.message, escrow_release: completed.escrow_release },
        portal_before: { escrow_held_gross: beforeComplete.stats.escrow_held_gross, released_earnings: beforeComplete.stats.released_earnings },
        portal_after: { escrow_held_gross: afterComplete.stats.escrow_held_gross, released_earnings: afterComplete.stats.released_earnings, platform_commission_paid: afterComplete.stats.platform_commission_paid },
      },
    };
  },

  async free() {
    const zoya = (await getLawyer("zoya-sheikh")).lawyer;
    ensure(zoya.consultation_fee === 0, `Expected Zoya Sheikh to be free legal aid, got ₹${zoya.consultation_fee}.`);
    const freeCreated = await createBooking({
      lawyer_id: "zoya-sheikh",
      slot_date: nextWorkingDay(zoya.working_days),
      slot_time: zoya.slots[0],
      mode: "phone",
      purpose: "advisory",
      notes: "Automated test-page free legal-aid booking.",
    });
    const freeBooking = freeCreated.booking;
    ensure(freeCreated.payment_required === false, "Free legal-aid booking should not require payment.");
    ensure(freeBooking.status === "confirmed" && freeBooking.payment_status === "not_required", "Free booking should be confirmed with payment not required.");
    ensure(freeBooking.fee === 0 && freeBooking.commission_amount === 0 && freeBooking.lawyer_payout === 0 && freeBooking.commission_percent === 0, "Free booking should have zero fee, commission and payout.");
    const payFreeError = await expectApiError(() => payBooking(freeBooking.id, { upi_id: "priya@okhdfcbank" }), 409);
    const freeCompleted = await completeBooking(freeBooking.id);
    ensure(freeCompleted.booking.status === "completed", "Free booking should complete.");
    ensure(freeCompleted.escrow_release === null, "Free booking should have no escrow release.");

    const kavya = (await getLawyer("kavya-reddy")).lawyer;
    const created = await createBooking({
      lawyer_id: "kavya-reddy",
      slot_date: nextWorkingDay(kavya.working_days),
      slot_time: kavya.slots[1],
      mode: firstMode(kavya, ["video"]),
      purpose: "advisory",
      notes: "Automated test-page booking: will be cancelled for a mock refund.",
    });
    ensure(created.payment_required === true, "Kavya Reddy's booking should require payment.");
    const paid = await payBooking(created.booking.id, { upi_id: "test.user@okaxis" });
    ensure(paid.status === "success" && paid.booking.payment_status === "escrow_held", "Second booking should reach escrow_held.");
    const cancelled = await cancelBooking(created.booking.id);
    ensure(cancelled.booking.status === "cancelled", `Expected cancelled status, got ${cancelled.booking.status}.`);
    ensure(cancelled.booking.payment_status === "refunded", `Expected refunded payment status, got ${cancelled.booking.payment_status}.`);
    ensure(cancelled.refunded === true, "Cancellation response should flag refunded=true.");
    ensure(cancelled.message.toLowerCase().includes("refund"), "Cancellation message should mention the refund.");
    ensure((cancelled.payments || []).some((p) => p.status === "refunded"), "Payment history should show the refunded payment.");

    return {
      detail: `Free legal aid (Zoya Sheikh) → confirmed with no payment (0% commission, pay attempt → 409, completes with nothing to release) · paid booking ${created.booking.id} cancelled → ${fmtInr(1200)} refunded from escrow to the mock UPI ID`,
      data: {
        free_booking: {
          id: freeBooking.id,
          status: freeCompleted.booking.status,
          payment_status: freeCompleted.booking.payment_status,
          pay_attempt_error: payFreeError,
          escrow_release: freeCompleted.escrow_release,
        },
        refund_booking: {
          id: cancelled.booking.id,
          status: cancelled.booking.status,
          payment_status: cancelled.booking.payment_status,
          refunded: cancelled.refunded,
          message: cancelled.message,
          payment_statuses: (cancelled.payments || []).map((p) => p.status),
        },
      },
    };
  },

  async ratings(shared) {
    const bookingId = shared.kavyaCompletedBookingId;
    ensure(!!bookingId, "A completed Kavya Reddy booking is needed from the booking check.");
    const params = {
      query: "workplace harassment ICC complaint",
      language: "te",
      city: "Hyderabad",
      auto_relax: false,
      limit: 3,
    };
    const before = await matchLawyers(params);
    const beforeRow = before.results.find((lw) => lw.id === "kavya-reddy");
    ensure(!!beforeRow, "Kavya Reddy should be in the strict Telugu + Hyderabad results before rating.");
    const beforeRating = beforeRow.match.breakdown.find((b) => b.key === "rating");
    ensure(!!beforeRating, "Rating breakdown row is missing.");
    const beforeAvg = beforeRow.rating_avg;
    const beforeCount = beforeRow.rating_count;
    const beforeScore = beforeRow.match.score;
    const newStars = beforeAvg > 3.2 ? 1 : 5;

    const rated = await createRating({
      lawyer_id: "kavya-reddy",
      booking_id: bookingId,
      rating: newStars,
      review: "Automated test-page review: submitted to prove that completed consultations feed the match score immediately.",
      tags: ["Practical next steps"],
      reviewer_name: "Test page (demo)",
    });
    ensure(rated.rating.booking_id === bookingId, "Rating should be linked to the completed booking.");
    ensure(rated.aggregate_change.before_count === beforeCount, "before_count should match the pre-rating count.");
    ensure(rated.aggregate_change.after_count === beforeCount + 1, "after_count should be incremented by one.");
    ensure(near(rated.lawyer.rating_avg, rated.aggregate_change.after_avg, 0.011), "Returned rating_avg should match aggregate_change.after_avg.");
    ensure(rated.aggregate_change.after_avg < beforeAvg === newStars < 3, "Average should move in the direction of the new review.");

    const duplicate = await expectApiError(
      () =>
        createRating({
          lawyer_id: "kavya-reddy",
          booking_id: bookingId,
          rating: 5,
          review: "Duplicate rating should be rejected.",
        }),
      409,
    );

    const after = await matchLawyers(params);
    const afterRow = after.results.find((lw) => lw.id === "kavya-reddy");
    ensure(!!afterRow, "Kavya Reddy should still be in the strict results after the new review.");
    const afterRating = afterRow.match.breakdown.find((b) => b.key === "rating");
    ensure(!!afterRating, "Rating breakdown row is missing after the review.");
    ensure(afterRow.rating_count === beforeCount + 1, "Match result should carry the new review count.");
    ensure(near(afterRow.rating_avg, rated.lawyer.rating_avg, 0.011), "Match result should carry the recalculated average.");
    ensure(afterRating.points !== beforeRating.points, "The rating component points should change.");
    ensure(
      newStars < 3 ? afterRating.points < beforeRating.points : afterRating.points > beforeRating.points,
      "Rating points should move in the direction of the new review.",
    );
    ensure(afterRow.match.score !== beforeScore, "The total match score should change after the review.");
    ensure(
      newStars < 3 ? afterRow.match.score < beforeScore : afterRow.match.score > beforeScore,
      "Total score should move in the direction of the new review.",
    );
    ensure(near(sumPoints(afterRow.match.breakdown), afterRow.match.score, 0.2), "Breakdown should still sum to the new score.");

    const profileAfter = await getLawyer("kavya-reddy");
    ensure(profileAfter.lawyer.rating_count === beforeCount + 1, "Profile rating_count should reflect the new review.");
    ensure(near(profileAfter.lawyer.rating_avg, rated.lawyer.rating_avg, 0.011), "Profile rating_avg should reflect the new review.");
    ensure(profileAfter.reviews.some((review) => review.booking_id === bookingId), "Profile reviews should include the new review.");

    return {
      detail: `${newStars}★ review on completed booking ${bookingId} · ${beforeAvg.toFixed(2)}★ (${beforeCount}) → ${afterRow.rating_avg.toFixed(2)}★ (${afterRow.rating_count}) · rating component ${beforeRating.points.toFixed(2)} → ${afterRating.points.toFixed(2)} pts · strict match score ${beforeScore.toFixed(1)}% → ${afterRow.match.score.toFixed(1)}% · duplicate booking review → 409`,
      data: {
        strict_query: params,
        before: { avg: beforeAvg, count: beforeCount, score: beforeScore, rating_points: beforeRating.points, rank: beforeRow.match.rank },
        submitted: { rating: newStars, booking_id: bookingId, aggregate_change: rated.aggregate_change, message: rated.message },
        duplicate_error: duplicate,
        after: { avg: afterRow.rating_avg, count: afterRow.rating_count, score: afterRow.match.score, rating_points: afterRating.points, rank: afterRow.match.rank },
        matching_impact: rated.matching_impact,
      },
    };
  },

  async editor() {
    const before = await getLawyer("priya-nair");
    const original = before.lawyer.languages;
    ensure(!original.includes("kn"), "Expected Priya Nair not to list Kannada before the edit.");
    let updated: Lawyer | null = null;
    let strictIds: string[] = [];
    let relaxedCodes: string[] = [];
    try {
      const response = await updateLawyer("priya-nair", { languages: [...original, "kn"] });
      updated = response.lawyer;
      ensure(updated.languages.includes("kn"), "PATCH response should include the added language.");
      ensure(updated.language_names.includes("Kannada"), "Derived language names should include Kannada.");
      const match = await matchLawyers({
        query: "Someone made a fake Instagram profile with morphed photos of me and is blackmailing me",
        language: "kn",
        city: "Kochi",
        auto_relax: false,
        limit: 5,
      });
      relaxedCodes = match.relaxations.map((step) => step.code);
      ensure(relaxedCodes.length === 0, `Expected no widening for a strict match, got ${relaxedCodes.join(", ")}.`);
      strictIds = match.results.map((lw) => lw.id);
      ensure(strictIds.includes("priya-nair"), "Priya Nair should now appear in strict Kannada + Kochi cyberstalking matches.");
      ensure(match.results.every((lw) => lw.verified), "Results should be verified.");
    } finally {
      await updateLawyer("priya-nair", { languages: original });
    }
    const restored = await getLawyer("priya-nair");
    ensure(JSON.stringify(restored.lawyer.languages) === JSON.stringify(original), "Original languages should be restored after the check.");

    return {
      detail: `PATCH added Kannada to Priya Nair → strict Kannada + Kochi cyberstalking match returned [${strictIds.join(", ")}] · languages restored to [${original.join(", ")}]`,
      data: {
        before_languages: original,
        patched_languages: updated?.languages,
        strict_match_ids: strictIds,
        restored_languages: restored.lawyer.languages,
      },
    };
  },

  async negative() {
    const badCity = await expectApiError(
      () => matchLawyers({ query: "dowry harassment", city: "Atlantis" }),
      422,
    );
    const badConsent = await expectApiError(
      () => createIntake("ananya-sharma", { query: "dowry harassment", consent: false }),
      400,
    );
    const priya = (await getLawyer("priya-nair")).lawyer;
    const temp = await createBooking({
      lawyer_id: "priya-nair",
      slot_date: nextWorkingDay(priya.working_days),
      slot_time: priya.slots[0],
      mode: firstMode(priya, ["phone"]),
      purpose: "advisory",
      notes: "Temporary booking for negative payment validation; cancelled at the end of this check.",
    });
    let badUpi = "";
    let unknownBooking = "";
    try {
      badUpi = await expectApiError(() => payBooking(temp.booking.id, { upi_id: "not-a-upi" }), 422);
      unknownBooking = await expectApiError(
        () => payBooking("BK-DOES-NOT-EXIST", { upi_id: "priya@okhdfcbank" }),
        404,
      );
    } finally {
      await cancelBooking(temp.booking.id);
    }
    const badRating = await expectApiError(
      () => createRating({ lawyer_id: "priya-nair", rating: 6, review: "Out-of-range rating should be rejected." }),
      422,
    );
    const after = await getLawyer("priya-nair");
    ensure(after.lawyer.rating_count === priya.rating_count, "Rejected rating must not change the review count.");

    return {
      detail: `Unknown city → 422 · consent false → 400 · bad UPI ID → 422 · unknown booking → 404 · 6★ rating → 422 · temporary booking ${temp.booking.id} cancelled, rating count unchanged (${after.lawyer.rating_count})`,
      data: {
        bad_city: badCity,
        missing_consent: badConsent,
        bad_upi: badUpi,
        unknown_booking: unknownBooking,
        bad_rating: badRating,
        temp_booking_cancelled: temp.booking.id,
      },
    };
  },

  async ngo(shared) {
    const overview = await getAdminOverview();
    const k = overview.kpis;
    ensure(k.lawyers_total === 37, `Expected 37 advocates in admin overview, got ${k.lawyers_total}.`);
    ensure(k.leads_total >= 1, "Admin overview should include at least the lead created in this run.");
    ensure(k.bookings_total >= 3, `Expected at least 3 bookings from this run, got ${k.bookings_total}.`);
    ensure(k.released_to_lawyers >= 1020, `Released to advocates should be at least ₹1,020, got ₹${k.released_to_lawyers}.`);
    ensure(k.platform_commission_earned >= 180, `Commission earned should be at least ₹180, got ₹${k.platform_commission_earned}.`);
    ensure(k.escrow_held_gross >= 0, "Escrow held cannot be negative.");
    ensure(overview.lawyers_by_specialty.length === 13, "All 13 specialties should be present in the admin overview.");
    ensure(overview.lawyers_by_city.length >= 16, "All 16 cities should be present in the admin overview.");
    const leadIds = overview.recent_leads.map((lead) => lead.id);
    ensure(shared.leadId ? leadIds.includes(shared.leadId) : leadIds.length >= 1, "Recent leads should include the lead created by this run.");
    const bookingIds = overview.recent_bookings.map((booking) => booking.id);
    ensure(
      shared.kavyaCompletedBookingId ? bookingIds.includes(shared.kavyaCompletedBookingId) : bookingIds.length > 0,
      "Recent bookings should include the completed Kavya Reddy booking from this run.",
    );
    const statusSum = Object.values(overview.leads_by_status).reduce((sum, value) => sum + value, 0);
    ensure(statusSum === k.leads_total, "Leads by status should add up to the total leads KPI.");
    const paymentStatuses = overview.recent_payments.map((payment) => payment.status);
    ensure(paymentStatuses.includes("failed") || paymentStatuses.includes("released"), "Recent payments should include the mock UPI attempts from this run.");

    // Verification toggle: unverify → hidden from public directory + matcher → re-verify.
    const target = "meera-krishnan";
    const beforePublic = await listLawyers({ limit: 100 });
    ensure(beforePublic.items.some((lw) => lw.id === target), "Meera Krishnan should start out visible in the public directory.");
    const beforeOverview = await getAdminOverview();
    let hiddenTotal = 0;
    let hiddenInMatch = false;
    let toggledName = "";
    try {
      const unverified = await verifyLawyer(target, false);
      ensure(unverified.lawyer.verified === false, "Unverify response should set verified=false.");
      toggledName = unverified.lawyer.name;
      const hidden = await listLawyers({ limit: 100 });
      hiddenTotal = hidden.total;
      ensure(!hidden.items.some((lw) => lw.id === target), "Unverified advocate should be hidden from GET /lawyers.");
      ensure(hidden.total === beforePublic.total - 1, "Public directory total should drop by one while unverified.");
      const match = await matchLawyers({
        query: "domestic violence protection order and dowry harassment",
        language: "en",
        city: "Bengaluru",
        limit: 10,
      });
      hiddenInMatch = match.results.some((lw) => lw.id === target);
      ensure(!hiddenInMatch, "Unverified advocate should not appear in match results.");
    } finally {
      const restored = await verifyLawyer(target, true);
      ensure(restored.lawyer.verified === true, "Re-verify response should set verified=true.");
    }
    const afterPublic = await listLawyers({ limit: 100 });
    ensure(afterPublic.items.some((lw) => lw.id === target), "Re-verified advocate should be visible in the public directory again.");
    ensure(afterPublic.total === beforePublic.total, "Public directory total should return to its previous value after re-verifying.");

    return {
      detail: `NGO KPIs: ${k.leads_total} lead(s), ${k.bookings_total} booking(s), ${fmtInr(k.gmv_confirmed)} GMV, ${fmtInr(k.released_to_lawyers)} released, ${fmtInr(k.platform_commission_earned)} commission earned, ${k.escrow_held_gross > 0 ? `${fmtInr(k.escrow_held_gross)} in escrow` : "nothing left in escrow"} · unverifying ${toggledName} hid them from the directory (${beforePublic.total} → ${hiddenTotal}) and matcher, then re-verify restored visibility`,
      data: {
        kpis: k,
        leads_by_status: overview.leads_by_status,
        leads_by_purpose: overview.leads_by_purpose,
        bookings_by_status: overview.bookings_by_status,
        verification_toggle: {
          advocate: target,
          directory_total_before: beforePublic.total,
          directory_total_hidden: hiddenTotal,
          hidden_in_strict_match: hiddenInMatch,
          directory_total_restored: afterPublic.total,
          verified_before: beforeOverview.kpis.lawyers_verified,
        },
      },
    };
  },
};

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

interface RunSummary {
  passed: number;
  failed: number;
  totalMs: number;
  finishedAt: string;
}

interface Banner {
  tone: "success" | "error" | "info";
  text: string;
}

const FEATURE_SUMMARY: { feature: string; title: string; icon: IconName }[] = [
  { feature: "F20", title: "Purpose classification", icon: "compass" },
  { feature: "F21", title: "Specialty taxonomy", icon: "list" },
  { feature: "F22", title: "Filters that prioritise and widen", icon: "filter" },
  { feature: "F23", title: "Top 3 explained matches", icon: "sparkles" },
  { feature: "F24", title: "Intake summary + share links", icon: "whatsapp" },
  { feature: "F25", title: "Ratings loop that feeds matching", icon: "star" },
  { feature: "F26", title: "Lawyer portal + NGO dashboard", icon: "briefcase" },
  { feature: "F27", title: "Booking, mock UPI & escrow", icon: "wallet" },
];

function statusIcon(status: CheckStatus): React.ReactNode {
  if (status === "pass") return <Icon name="check" size={17} />;
  if (status === "fail") return <Icon name="x" size={17} />;
  if (status === "running") return <span className="spinner spinner-sm" aria-hidden="true" />;
  return <span className="check-dot" aria-hidden="true" />;
}

export default function TestPage() {
  const [results, setResults] = useState<Record<string, CheckResult>>(() => pendingResults());
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [copied, setCopied] = useState(false);
  const runningRef = useRef(false);

  const ordered = CHECKS.map((def) => results[def.id]);
  const passed = ordered.filter((item) => item.status === "pass").length;
  const failed = ordered.filter((item) => item.status === "fail").length;
  const completed = passed + failed;
  const total = CHECKS.length;

  function patchResult(id: string, patch: Partial<CheckResult>) {
    setResults((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }

  async function runAll() {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    setBanner(null);
    setSummary(null);
    setCopied(false);
    setResults(pendingResults());
    const shared: SharedState = {};
    let passCount = 0;
    let failCount = 0;
    const startedAll = performance.now();

    for (const def of CHECKS) {
      const t0 = performance.now();
      patchResult(def.id, { status: "running", detail: "", ms: 0, data: undefined });
      await new Promise((resolve) => window.setTimeout(resolve, 35));
      try {
        const output = await IMPLEMENTATIONS[def.id](shared);
        const ms = Math.round(performance.now() - t0);
        passCount += 1;
        patchResult(def.id, {
          status: "pass",
          detail: output.detail,
          ms,
          data: output.data === undefined ? null : output.data,
        });
      } catch (err) {
        const ms = Math.round(performance.now() - t0);
        failCount += 1;
        patchResult(def.id, {
          status: "fail",
          detail: errorMessage(err),
          ms,
          data: err instanceof ApiError ? { http_status: err.status } : null,
        });
      }
      await new Promise((resolve) => window.setTimeout(resolve, 35));
    }

    const totalMs = Math.round(performance.now() - startedAll);
    runningRef.current = false;
    setRunning(false);
    setSummary({ passed: passCount, failed: failCount, totalMs, finishedAt: new Date().toISOString() });
  }

  async function handleReset() {
    if (runningRef.current) return;
    setResetting(true);
    try {
      const response = await resetDemo();
      setResetOpen(false);
      setResults(pendingResults());
      setSummary(null);
      setCopied(false);
      setBanner({
        tone: "success",
        text: `${response.message} You can run the checks again from a clean slate.`,
      });
    } catch (err) {
      setResetOpen(false);
      setBanner({ tone: "error", text: errorMessage(err) });
    } finally {
      setResetting(false);
    }
  }

  async function copyReport() {
    const report = {
      generated_at: new Date().toISOString(),
      summary: summary
        ? { passed: summary.passed, failed: summary.failed, total_ms: summary.totalMs }
        : null,
      checks: ordered.map((item) => ({
        id: item.id,
        feature: item.feature,
        title: item.title,
        status: item.status,
        ms: item.ms,
        detail: item.detail,
        data: item.data ?? null,
      })),
    };
    const text = JSON.stringify(report, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
        setCopied(true);
      } catch {
        setCopied(false);
      }
      document.body.removeChild(area);
    }
    window.setTimeout(() => setCopied(false), 2400);
  }

  const progressPct = total ? Math.round((completed / total) * 100) : 0;

  return (
    <div className="container page-pad test-page">
      <div className="test-hero">
        <div className="test-hero-copy">
          <p className="eyebrow">Standalone test page · Features 20–27</p>
          <h1 className="page-title">Test the whole Lawyer Matching slice, live</h1>
          <p className="page-lead">
            One click runs {total} checks against the real FastAPI + SQLite backend through the same
            API the website uses. Every check creates and reads real records in the local demo
            database — an intake lead, four bookings, mock UPI attempts, an escrow release, a refund, a
            review, a profile edit and a verification toggle — then shows you the evidence.
          </p>
          <div className="test-hero-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => void runAll()} disabled={running}>
              <Icon name={running ? "refresh" : "sparkles"} size={18} />
              {running ? `Running checks… ${completed}/${total}` : summary ? "Run all checks again" : `Run all ${total} checks`}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-lg"
              onClick={() => setResetOpen(true)}
              disabled={running || resetting}
            >
              <Icon name="trash" size={16} /> Reset demo data
            </button>
            {summary && (
              <button type="button" className="btn btn-ghost btn-lg" onClick={() => void copyReport()}>
                <Icon name={copied ? "check" : "copy"} size={16} /> {copied ? "Report copied" : "Copy JSON report"}
              </button>
            )}
          </div>
          <p className="field-hint">
            Expected result on a clean seed: <strong>{total} / {total} passed</strong>. Run “Reset demo
            data” afterwards to remove the records these checks created. If an earlier manual edit
            (for example, unverifying an advocate) broke a check, reset and run again.
          </p>
        </div>

        <aside className="test-hero-side">
          <div className="test-feature-card">
            <p className="panel-eyebrow">What gets exercised</p>
            <ul className="test-feature-list">
              {FEATURE_SUMMARY.map((item) => (
                <li key={item.feature}>
                  <span className="test-feature-icon">
                    <Icon name={item.icon} size={16} />
                  </span>
                  <span>
                    <strong>{item.feature}</strong> {item.title}
                  </span>
                </li>
              ))}
            </ul>
            <div className="test-endpoints">
              <span className="mono">POST /lawyers/match</span>
              <span className="mono">GET /lawyers/&#123;id&#125;</span>
              <span className="mono">POST /lawyers/&#123;id&#125;/intake</span>
              <span className="mono">POST /bookings/&#123;id&#125;/pay</span>
              <span className="mono">POST /ratings</span>
              <span className="mono">PATCH /lawyers/&#123;id&#125;</span>
            </div>
          </div>
        </aside>
      </div>

      {banner && (
        <div className={`alert alert-${banner.tone}`} role={banner.tone === "error" ? "alert" : "status"}>
          <Icon name={banner.tone === "error" ? "alert" : "check"} size={18} />
          <div>{banner.text}</div>
        </div>
      )}

      {/* ------------------------------ Run summary ------------------------------ */}
      {(running || summary) && (
        <section className={`panel test-summary${summary && summary.failed === 0 ? " is-all-pass" : summary && summary.failed > 0 ? " has-failures" : ""}`} aria-live="polite">
          <div className="test-summary-main">
            <div className="test-summary-counts">
              <div className="test-count">
                <span className="test-count-value">{passed}</span>
                <span className="test-count-label">passed</span>
              </div>
              <div className={`test-count${failed > 0 ? " is-fail" : ""}`}>
                <span className="test-count-value">{failed}</span>
                <span className="test-count-label">failed</span>
              </div>
              <div className="test-count test-count-muted">
                <span className="test-count-value">{total - completed}</span>
                <span className="test-count-label">{running ? "remaining" : "not run"}</span>
              </div>
            </div>
            <div className="test-progress">
              <div className="test-progress-head">
                <strong>
                  {running
                    ? `Running check ${Math.min(total, completed + 1)} of ${total}…`
                    : summary && summary.failed === 0
                      ? `All ${total} checks passed`
                      : summary
                        ? `${summary.passed} of ${total} checks passed — ${summary.failed} need attention`
                        : ""}
                </strong>
                <span className="muted small">
                  {summary ? `${(summary.totalMs / 1000).toFixed(1)}s total · finished ${new Date(summary.finishedAt).toLocaleTimeString("en-IN")}` : `${progressPct}%`}
                </span>
              </div>
              <div className="test-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={completed}>
                <span className="test-progress-fill is-pass" style={{ width: `${total ? (passed / total) * 100 : 0}%` }} />
                <span className="test-progress-fill is-fail" style={{ width: `${total ? (failed / total) * 100 : 0}%` }} />
              </div>
            </div>
          </div>
          {summary && (
            <div className="test-summary-actions">
              {summary.failed === 0 ? (
                <Pill tone="green" icon={<Icon name="check" size={13} />}>
                  Ready to demo
                </Pill>
              ) : (
                <Pill tone="rose" icon={<Icon name="alert" size={13} />}>
                  Check details below — or reset &amp; re-run
                </Pill>
              )}
              <Link href="/ngo" className="btn btn-outline btn-sm">
                <Icon name="building" size={15} /> See activity on the NGO dashboard
              </Link>
            </div>
          )}
        </section>
      )}

      {/* -------------------------------- Checks -------------------------------- */}
      <ol className="check-list">
        {ordered.map((item, index) => (
          <li className={`check-item is-${item.status}`} key={item.id} id={`check-${item.id}`}>
            <div className="check-status" aria-hidden="true">
              {statusIcon(item.status)}
            </div>
            <div className="check-main">
              <div className="check-head">
                <span className="check-num">{String(index + 1).padStart(2, "0")}</span>
                <Pill tone={item.tone}>{item.feature}</Pill>
                <h2 className="check-title">{item.title}</h2>
                <span className="check-meta">
                  {item.status === "pass" && <span className="check-verdict is-pass">PASS</span>}
                  {item.status === "fail" && <span className="check-verdict is-fail">FAIL</span>}
                  {item.status === "running" && <span className="check-verdict is-running">RUNNING</span>}
                  {item.ms > 0 && <span className="check-ms">{item.ms} ms</span>}
                </span>
              </div>
              <p className="check-desc">{item.description}</p>
              {item.status === "pass" && (
                <p className="check-detail check-detail-pass">
                  <Icon name="check" size={15} />
                  <span>{item.detail}</span>
                </p>
              )}
              {item.status === "fail" && (
                <p className="check-detail check-detail-fail" role="alert">
                  <Icon name="alert" size={15} />
                  <span>{item.detail}</span>
                </p>
              )}
              {item.status === "running" && (
                <p className="check-detail check-detail-running">
                  <span>Calling the live API and asserting the response…</span>
                </p>
              )}
              {(item.status === "pass" || item.status === "fail") && item.data !== undefined && item.data !== null && (
                <details className="check-json">
                  <summary>
                    <Icon name="file" size={14} /> View JSON evidence
                  </summary>
                  <pre className="summary-box">{JSON.stringify(item.data, null, 2)}</pre>
                </details>
              )}
            </div>
          </li>
        ))}
      </ol>

      <section className="panel test-notes">
        <div>
          <p className="panel-eyebrow">What this page touches</p>
          <h2 className="panel-title">Mutating checks — reset when you are done</h2>
          <ul className="test-notes-list">
            <li>
              <strong>Creates:</strong> 1 intake lead for Ananya Sharma, 4 bookings (Kavya Reddy ×3, Zoya
              Sheikh ×1), several mock UPI attempts (one failed, three successful, one refunded), 1
              rating on Kavya Reddy and temporary edits to Priya Nair &amp; Meera Krishnan that are
              restored in <code>finally</code> blocks.
            </li>
            <li>
              <strong>Changes live data:</strong> Kavya Reddy permanently gains the test review and
              rating count until you reset. That is intentional — the ratings loop check proves the
              match score moves.
            </li>
            <li>
              <strong>Safe cleanup:</strong> “Reset demo data” restores the 37 fictional advocates, the
              seeded reviews and clears all leads, bookings, payments and extra ratings.
            </li>
            <li>
              <strong>No real payments:</strong> every UPI collect is simulated on the local backend. No
              payment network is contacted.
            </li>
          </ul>
        </div>
        <div className="test-notes-side">
          <p className="field-hint">
            Prefer the command line? The same behaviour is covered by the backend pytest suite in{" "}
            <code>backend/tests</code> (run <code>python -m pytest</code> from the backend folder).
          </p>
          <div className="test-quick-links">
            <Link href="/match" className="btn btn-outline btn-sm">
              <Icon name="sparkles" size={15} /> Try the matcher
            </Link>
            <Link href="/ngo" className="btn btn-outline btn-sm">
              <Icon name="building" size={15} /> NGO dashboard
            </Link>
            <Link href="/portal" className="btn btn-outline btn-sm">
              <Icon name="briefcase" size={15} /> Lawyer portal
            </Link>
          </div>
        </div>
      </section>

      <DisclaimerNote />

      <Modal
        open={resetOpen}
        onClose={() => {
          if (!resetting) setResetOpen(false);
        }}
        title="Reset the demo database?"
        subtitle="Restores the seeded state and clears all leads, bookings, payments and new reviews."
        size="md"
      >
        <p className="modal-text">
          This restores the 37 fictional advocates and their seeded reviews, and permanently clears
          every lead, booking, mock payment and extra review created during the demo or by these
          checks. Portal sessions and saved intake context in this browser are left untouched.
        </p>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setResetOpen(false)} disabled={resetting}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void handleReset()} disabled={resetting}>
            <Icon name="trash" size={16} /> {resetting ? "Resetting…" : "Reset demo data"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
