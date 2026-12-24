"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { DisclaimerNote } from "@/features/lawyers/components/DisclaimerNote";
import { HelpFirst } from "@/features/lawyers/components/HelpFirst";
import { Icon, PurposeIcon, type IconName } from "@/features/lawyers/components/Icons";
import { IntakeModal } from "@/features/lawyers/components/IntakeModal";
import { MatchCard } from "@/features/lawyers/components/MatchCard";
import { Pill } from "@/features/lawyers/components/Pill";
import { matchLawyers } from "@/features/lawyers/lib/api";
import { inr } from "@/features/lawyers/lib/format";
import { errorMessage, useTaxonomy } from "@/features/lawyers/lib/hooks";
import type { MatchedLawyer, MatchRequest, MatchResponse, PurposeId } from "@/features/lawyers/lib/types";

const PURPOSES: { id: PurposeId; label: string }[] = [
  { id: "advisory", label: "Advisory" },
  { id: "mediation", label: "Mediation" },
  { id: "filing", label: "Filing" },
  { id: "defense", label: "Defense" },
];

const BUDGET_PRESETS = [
  { value: "any", label: "Any budget" },
  { value: "0", label: "Free legal aid only (₹0)" },
  { value: "500", label: "Up to ₹500" },
  { value: "1000", label: "Up to ₹1,000" },
  { value: "1500", label: "Up to ₹1,500" },
  { value: "2500", label: "Up to ₹2,500" },
];

const PRESET_VALUES = ["0", "500", "1000", "1500", "2500"];

const EXAMPLES: { label: string; icon: IconName; q: string; language: string; city: string }[] = [
  {
    label: "Domestic violence · legal aid",
    icon: "heart",
    q: "My husband beats me and demands dowry. I cannot afford a lawyer and want to file a complaint.",
    language: "hi",
    city: "Delhi",
  },
  {
    label: "POSH at work",
    icon: "briefcase",
    q: "My manager at work has been sexually harassing me. I want to file a complaint with the Internal Committee.",
    language: "en",
    city: "Mumbai",
  },
  {
    label: "Cyberstalking",
    icon: "shield",
    q: "Someone made a fake Instagram profile with morphed photos of me and is blackmailing me",
    language: "kn",
    city: "Bengaluru",
  },
  {
    label: "Mediation for divorce",
    icon: "chat",
    q: "I want mediation and a mutual settlement for divorce, without going to court",
    language: "hi",
    city: "Pune",
  },
];

interface LastRun {
  query: string;
  issueTags: string[];
  purpose: PurposeId | null;
  language: string | null;
  city: string | null;
}

const SOURCE_LABEL: Record<string, string> = {
  explicit: "Purpose you selected",
  keywords: "Auto-classified from words in your story",
  issue_default: "Inferred from the detected issue — no purpose words in the story",
  default: "No story yet — defaulting to advisory. Add details or pick a purpose.",
};

export function MatchWizard() {
  const searchParams = useSearchParams();
  const { taxonomy } = useTaxonomy();

  const [initial] = useState(() => {
    const params = new URLSearchParams(searchParams ? searchParams.toString() : "");
    const fee = (params.get("max_fee") || "").trim();
    const feeValid = /^\d+$/.test(fee);
    const preset = !feeValid ? "any" : PRESET_VALUES.includes(fee) ? fee : "custom";
    const purposeParam = params.get("purpose") || "";
    const purposeOk = ["advisory", "mediation", "filing", "defense"].includes(purposeParam);
    return {
      query: params.get("q") || "",
      issues: (params.get("issues") || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
        .slice(0, 8),
      purpose: (purposeOk ? purposeParam : "") as PurposeId | "",
      language: params.get("language") || "",
      city: params.get("city") || "",
      preset,
      customBudget: preset === "custom" ? fee : "",
      proBono: params.get("pro_bono") === "1" || params.get("pro_bono") === "true",
      autoRelax: !(params.get("relax") === "0" || params.get("auto_relax") === "0"),
      autoStart: params.get("auto") === "1",
    };
  });

  const [query, setQuery] = useState(initial.query);
  const [selectedIssues, setSelectedIssues] = useState<string[]>(initial.issues);
  const [purpose, setPurpose] = useState<PurposeId | "">(initial.purpose);
  const [language, setLanguage] = useState(initial.language);
  const [city, setCity] = useState(initial.city);
  const [budgetPreset, setBudgetPreset] = useState(initial.preset);
  const [customBudget, setCustomBudget] = useState(initial.customBudget);
  const [proBonoOnly, setProBonoOnly] = useState(initial.proBono);
  const [autoRelax, setAutoRelax] = useState(initial.autoRelax);

  const [result, setResult] = useState<MatchResponse | null>(null);
  const [lastRun, setLastRun] = useState<LastRun | null>(null);
  const [matching, setMatching] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [intakeLawyer, setIntakeLawyer] = useState<MatchedLawyer | null>(null);
  const [showStory, setShowStory] = useState(true);
  const autoRan = useRef(false);

  const budgetValue = useMemo(() => {
    if (budgetPreset === "any") return null;
    if (budgetPreset === "custom") {
      const parsed = Number(customBudget);
      if (customBudget.trim() === "" || !Number.isFinite(parsed) || parsed < 0) return null;
      return Math.min(100000, Math.floor(parsed));
    }
    return Number(budgetPreset);
  }, [budgetPreset, customBudget]);

  async function runMatch() {
    setMatching(true);
    setMatchError(null);
    const payload: MatchRequest = {
      query: query.trim(),
      issue_tags: selectedIssues,
      purpose: purpose || null,
      language: language || null,
      city: city || null,
      max_fee: budgetValue,
      pro_bono_only: proBonoOnly,
      limit: 3,
      auto_relax: autoRelax,
    };
    try {
      const response = await matchLawyers(payload);
      setResult(response);
      setLastRun({
        query: query.trim(),
        issueTags: [...selectedIssues],
        purpose: purpose || null,
        language: language || null,
        city: city || null,
      });
      setShowStory(false);
      window.setTimeout(() => {
        document.getElementById("match-results")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 80);
    } catch (error) {
      setResult(null);
      setMatchError(errorMessage(error));
    } finally {
      setMatching(false);
    }
  }

  useEffect(() => {
    if (initial.autoStart && !autoRan.current) {
      autoRan.current = true;
      void runMatch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleIssue(tag: string) {
    setSelectedIssues((current) => {
      if (current.includes(tag)) return current.filter((item) => item !== tag);
      if (current.length >= 8) return current;
      return [...current, tag];
    });
  }

  function applyExample(example: (typeof EXAMPLES)[number]) {
    setQuery(example.q);
    setLanguage(example.language);
    setCity(example.city);
  }

  function resetAll() {
    setQuery("");
    setSelectedIssues([]);
    setPurpose("");
    setLanguage("");
    setCity("");
    setBudgetPreset("any");
    setCustomBudget("");
    setProBonoOnly(false);
    setAutoRelax(true);
    setResult(null);
    setLastRun(null);
    setMatchError(null);
    setShowStory(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Findings derived from the last response -----------------------------------
  const issueLabel = (tag: string) => taxonomy?.issues.find((issue) => issue.id === tag)?.short || tag.replace(/_/g, " ");
  const specialtyLabel = (id: string) => {
    if (result) {
      for (const issue of result.specialty_map.per_issue) {
        const found = issue.specialties.find((spec) => spec.id === id);
        if (found) return found.short;
      }
    }
    return taxonomy?.specialties.find((spec) => spec.id === id)?.short || id;
  };
  const detectedMap = useMemo(() => {
    const map = new Map<string, string[]>();
    if (result) {
      for (const item of result.issue_detection.detected) {
        map.set(item.tag, item.matched_keywords);
      }
    }
    return map;
  }, [result]);

  const activeFilters: string[] = [];
  if (result) {
    if (result.filters_applied.language_name) activeFilters.push(`Language: ${result.filters_applied.language_name}`);
    if (result.filters_applied.city) activeFilters.push(`City: ${result.filters_applied.city}, ${result.filters_applied.state}`);
    if (result.filters_applied.max_fee === 0) {
      activeFilters.push(
        result.filters_applied.max_fee_implied_by_legal_aid
          ? "Budget: Free legal aid (₹0) — auto from your story"
          : "Budget: Free legal aid only (₹0)",
      );
    } else if (result.filters_applied.max_fee !== null) {
      activeFilters.push(`Budget: up to ${inr(result.filters_applied.max_fee)}`);
    }
    if (result.filters_applied.pro_bono_only) activeFilters.push("Pro-bono advocates only");
    activeFilters.push(autoRelax ? "Auto-widen: on" : "Auto-widen: off (strict)");
  }

  const focusSpecs = result
    ? Object.entries(result.specialty_map.normalized)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
    : [];

  return (
    <div className="container page-pad match-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">Features 20–24 · Find a lawyer</p>
          <h1 className="page-title">Tell us what is happening</h1>
          <p className="page-lead">
            Write in your own words — English, Hindi, Hinglish or any supported language. We classify
            the purpose, map the issues to specialties, and return the top 3 verified advocates with a
            score you can inspect.
          </p>
        </div>
        <div className="page-head-actions">
          <Pill tone="plum" icon={<Icon name="lock" size={13} />}>
            Nothing is shared until you choose
          </Pill>
        </div>
      </div>

      <div className="wizard-layout">
        {/* ------------------------------ Story ------------------------------ */}
        <section className="card story-card" aria-labelledby="story-heading">
          <div className="card-head">
            <div className="card-step">1</div>
            <div>
              <h2 id="story-heading" className="card-title">Your story</h2>
              <p className="card-sub">
                No legal terms needed. Say what happened, what you are afraid of, and what you want to
                happen next.
              </p>
            </div>
          </div>

          {showStory || !result ? (
            <>
              <div className="example-row">
                <span className="example-label">Try an example:</span>
                {EXAMPLES.map((example) => (
                  <button
                    type="button"
                    key={example.label}
                    className="chip-btn"
                    onClick={() => applyExample(example)}
                  >
                    <Icon name={example.icon} size={14} />
                    {example.label}
                  </button>
                ))}
              </div>

              <label className="field">
                <span className="sr-only">Describe your situation</span>
                <textarea
                  className="textarea textarea-story"
                  rows={6}
                  maxLength={4000}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Example: My husband beats me and my in-laws demand dowry. I cannot afford a lawyer and I am scared to go to the police alone. I want to file a complaint."
                />
                <span className="field-hint">
                  {query.length}/4000 characters · We look for issues, purpose, legal-aid cues and
                  urgency. Only the first 600 characters are ever included in an intake summary, and
                  only after you consent.
                </span>
              </label>

              <div className="issue-picker">
                <div className="issue-picker-head">
                  <span className="field-label">
                    Issue areas <em>optional — we detect these automatically</em>
                  </span>
                  {selectedIssues.length > 0 && (
                    <button type="button" className="text-btn" onClick={() => setSelectedIssues([])}>
                      Clear selected
                    </button>
                  )}
                </div>
                <div className="chip-cloud">
                  {(taxonomy?.issues || []).map((issue) => {
                    const active = selectedIssues.includes(issue.id);
                    const disabled = !active && selectedIssues.length >= 8;
                    return (
                      <button
                        type="button"
                        key={issue.id}
                        className={`select-chip${active ? " is-selected" : ""}`}
                        aria-pressed={active}
                        disabled={disabled}
                        title={issue.description}
                        onClick={() => toggleIssue(issue.id)}
                      >
                        {active && <Icon name="check" size={13} />}
                        {issue.short}
                      </button>
                    );
                  })}
                </div>
                <p className="field-hint">
                  Not sure? Leave blank — the classifier reads your story and lists every detected
                  issue with the words that triggered it.
                </p>
              </div>
            </>
          ) : (
            <div className="story-collapsed">
              <p className="story-quoted">“{lastRun?.query ? lastRun.query : "No story text — matched using selected issues and preferences."}”</p>
              <div className="story-collapsed-actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowStory(true)}>
                  <Icon name="file" size={15} /> Edit story
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={resetAll}>
                  <Icon name="refresh" size={15} /> Start over
                </button>
              </div>
            </div>
          )}
        </section>

        {/* --------------------------- Preferences --------------------------- */}
        <section className="card prefs-card" aria-labelledby="prefs-heading">
          <div className="card-head">
            <div className="card-step">2</div>
            <div>
              <h2 id="prefs-heading" className="card-title">Preferences</h2>
              <p className="card-sub">
                All optional — skip anything you do not want to filter on. Skipped criteria are removed
                from the score, so it always stays out of 100.
              </p>
            </div>
          </div>

          <div className="pref-block">
            <span className="field-label">
              What kind of help do you need? <em>auto-detected unless you choose</em>
            </span>
            <div className="segmented" role="group" aria-label="Purpose override">
              <button
                type="button"
                className={`segment${purpose === "" ? " is-active" : ""}`}
                aria-pressed={purpose === ""}
                onClick={() => setPurpose("")}
              >
                <Icon name="sparkles" size={15} /> Auto-detect
              </button>
              {PURPOSES.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={`segment${purpose === item.id ? " is-active" : ""}`}
                  aria-pressed={purpose === item.id}
                  onClick={() => setPurpose(item.id)}
                >
                  <PurposeIcon purpose={item.id} size={15} /> {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-grid three">
            <label className="field">
              <span className="field-label">Language</span>
              <select className="select" value={language} onChange={(event) => setLanguage(event.target.value)}>
                <option value="">Any language</option>
                {(taxonomy?.languages || []).map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name}
                    {lang.lawyer_count ? ` (${lang.lawyer_count} advocates)` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">City</span>
              <select className="select" value={city} onChange={(event) => setCity(event.target.value)}>
                <option value="">Anywhere in India</option>
                {(taxonomy?.cities || []).map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}, {c.state}
                    {c.lawyer_count ? ` (${c.lawyer_count})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Budget per consultation</span>
              <select
                className="select"
                value={budgetPreset}
                onChange={(event) => setBudgetPreset(event.target.value)}
              >
                {BUDGET_PRESETS.map((preset) => (
                  <option key={preset.value} value={preset.value}>
                    {preset.label}
                  </option>
                ))}
                <option value="custom">Custom amount…</option>
              </select>
            </label>
          </div>

          {budgetPreset === "custom" && (
            <label className="field field-inline">
              <span className="field-label">Maximum fee (₹)</span>
              <input
                className="input input-sm"
                type="number"
                min={0}
                max={100000}
                step={100}
                value={customBudget}
                onChange={(event) => setCustomBudget(event.target.value)}
                placeholder="e.g. 800"
              />
            </label>
          )}

          <div className="toggle-row">
            <label className="switch-row">
              <input
                type="checkbox"
                checked={proBonoOnly}
                onChange={(event) => setProBonoOnly(event.target.checked)}
              />
              <span className="switch-ui" aria-hidden="true" />
              <span>
                <strong>Pro-bono advocates only</strong>
                <em>Show only advocates who accept free or legal-aid matters</em>
              </span>
            </label>
            <label className="switch-row">
              <input
                type="checkbox"
                checked={autoRelax}
                onChange={(event) => setAutoRelax(event.target.checked)}
              />
              <span className="switch-ui" aria-hidden="true" />
              <span>
                <strong>Auto-widen if fewer than 3 match</strong>
                <em>Widen location → budget → language → pro-bono → purpose, and label every result</em>
              </span>
            </label>
          </div>

          <div className="pref-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => void runMatch()} disabled={matching}>
              <Icon name="sparkles" size={18} />
              {matching ? "Finding matches..." : result ? "Update my top 3 matches" : "Get my top 3 matches"}
            </button>
            {result && (
              <button type="button" className="btn btn-ghost" onClick={resetAll}>
                Start over
              </button>
            )}
            <span className="field-hint pref-hint">
              {budgetPreset === "any" && "No budget? Fee fit is left out of the score."}
              {budgetPreset === "0" && "₹0 budget shows free legal-aid and pro-bono advocates."}
              {budgetPreset !== "any" && budgetPreset !== "0" && budgetValue !== null && `Showing consultations up to ${inr(budgetValue)} first.`}
            </span>
          </div>
        </section>

        {/* ------------------------------ Results ----------------------------- */}
        <div id="match-results" className="results-anchor" aria-live="polite">
          {matching && (
            <div className="results-loading">
              <div className="loading-head">
                <span className="spinner" aria-hidden="true" />
                <div>
                  <strong>Classifying your story and scoring 37 verified advocates…</strong>
                  <span>Applying filters, widening only if needed, and explaining every point.</span>
                </div>
              </div>
              <div className="skeleton-card">
                <div className="skeleton skeleton-avatar" />
                <div className="skeleton-lines">
                  <div className="skeleton skeleton-line w-40" />
                  <div className="skeleton skeleton-line w-70" />
                  <div className="skeleton skeleton-line w-55" />
                </div>
              </div>
            </div>
          )}

          {matchError && !matching && (
            <div className="alert alert-error" role="alert">
              <Icon name="alert" size={18} />
              <div>
                <strong>We could not run the match.</strong>
                <p>{matchError}</p>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => void runMatch()}>
                  <Icon name="refresh" size={15} /> Try again
                </button>
              </div>
            </div>
          )}

          {result && !matching && (
            <div className="results">
              {result.urgency === "high" && <HelpFirst />}
              <div className="results-head">
                <div>
                  <p className="eyebrow">Step 3 · Results</p>
                  <h2 className="section-title">
                    {result.results.length > 0
                      ? `Your top ${result.results.length} match${result.results.length === 1 ? "" : "es"}`
                      : "No matches yet"}
                  </h2>
                  <p className="section-lead">
                    {result.strict_pool_size} of {result.total_lawyers_considered} verified advocates
                    cleared every filter.
                    {result.relaxations.length > 0
                      ? ` Fewer than three relevant advocates fit, so the pool was widened in ${result.relaxations.length} step${result.relaxations.length === 1 ? "" : "s"} (pool: ${result.pool_size}).`
                      : " The results below all passed with no widening."}
                  </p>
                </div>
                <div className="filter-chips">
                  {activeFilters.map((filter) => (
                    <Pill key={filter} tone="outline">
                      {filter}
                    </Pill>
                  ))}
                </div>
              </div>

              {/* Classification panel */}
              <div className="classify-grid">
                <div className="panel classify-panel">
                  <div className="classify-main">
                    <span className={`classify-icon purpose-bg-${result.classification.purpose}`}>
                      <PurposeIcon purpose={result.classification.purpose} size={24} />
                    </span>
                    <div>
                      <p className="panel-eyebrow">Purpose classification</p>
                      <h3 className="classify-title">{result.classification.label}</h3>
                      <p className="classify-source">
                        {SOURCE_LABEL[result.classification.source] || result.classification.source}
                      </p>
                    </div>
                    <div className="classify-confidence">
                      <Pill
                        tone={
                          result.classification.confidence_label === "high"
                            ? "green"
                            : result.classification.confidence_label === "medium"
                              ? "marigold"
                              : "neutral"
                        }
                      >
                        {result.classification.confidence_label} confidence ·{" "}
                        {Math.round(result.classification.confidence * 100)}%
                      </Pill>
                    </div>
                  </div>

                  {result.classification.signals.length > 0 && (
                    <div className="signal-row">
                      <span className="signal-label">Words that triggered it:</span>
                      {result.classification.signals.slice(0, 5).map((signal, index) => (
                        <Pill key={`${signal.phrase}-${index}`} tone="outline">
                          “{signal.phrase}”
                        </Pill>
                      ))}
                    </div>
                  )}

                  <div className="classify-block">
                    <span className="signal-label">
                      Detected issues ({result.issue_detection.tags.length})
                    </span>
                    {result.issue_detection.tags.length === 0 ? (
                      <p className="muted small">
                        No specific issue was detected, so specialty fit is based on the practice areas
                        that usually handle {result.classification.short.toLowerCase()} matters.
                      </p>
                    ) : (
                      <div className="chip-cloud">
                        {result.issue_detection.tags.map((tag) => {
                          const keywords = detectedMap.get(tag) || [];
                          const fromPicker = result.issue_detection.provided.includes(tag);
                          return (
                            <Pill
                              key={tag}
                              tone="plum"
                              title={
                                keywords.length > 0
                                  ? `Triggered by: ${keywords.join(", ")}`
                                  : "You selected this issue"
                              }
                            >
                              {issueLabel(tag)}
                              {keywords.length > 0 && !fromPicker ? (
                                <em className="pill-detail"> · “{keywords[0]}”</em>
                              ) : fromPicker && keywords.length === 0 ? (
                                <em className="pill-detail"> · selected by you</em>
                              ) : null}
                            </Pill>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="classify-block">
                    <span className="signal-label">
                      Specialty focus{" "}
                      {result.specialty_map.basis === "purpose_default" && "(purpose-based fallback)"}
                    </span>
                    <div className="chip-cloud">
                      {focusSpecs.map(([spec, weight]) => (
                        <Pill key={spec} tone="teal">
                          {specialtyLabel(spec)} · {Math.round(weight * 100)}%
                        </Pill>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="side-stack">
                  {result.legal_aid.legal_aid && (
                    <div className="alert alert-aid">
                      <Icon name="heart" size={18} />
                      <div>
                        <strong>You may qualify for free legal aid.</strong>
                        <p>
                          {result.filters_applied.max_fee_implied_by_legal_aid
                            ? "We noticed cost cues in your story, so your budget is set to ₹0 and only free legal-aid or pro-bono advocates are shown. Pro-bono advocates appear as ₹0 for you."
                            : result.filters_applied.max_fee === 0
                              ? "Your budget is ₹0, so only free legal-aid and pro-bono advocates are shown. Pro-bono advocates appear as ₹0 for you."
                              : `We spotted cost cues (“${result.legal_aid.signals[0] || "legal aid"}”), but your chosen budget still applies. Advocates who accept pro-bono will show as ₹0 for you.`}
                        </p>
                        {result.legal_aid.signals.length > 0 && (
                          <div className="chip-cloud">
                            {result.legal_aid.signals.slice(0, 4).map((signal) => (
                              <Pill key={signal} tone="green">
                                “{signal}”
                              </Pill>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {result.relaxations.length > 0 && (
                    <div className="panel relax-panel">
                      <p className="panel-eyebrow">
                        <Icon name="alert" size={14} /> Filters widened ({result.relaxations.length})
                      </p>
                      <ol className="relax-trail">
                        {result.relaxations.map((step) => (
                          <li key={step.code}>
                            <strong>{step.label}</strong>
                            <span>{step.detail}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {result.notes.length > 0 && (
                    <div className="panel notes-panel">
                      <p className="panel-eyebrow">Good to know</p>
                      <ul className="notes-list">
                        {result.notes.map((note) => (
                          <li key={note}>
                            <Icon name="info" size={15} />
                            <span>{note}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {result.results.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-icon">
                    <Icon name="search" size={26} />
                  </span>
                  <h3>No verified advocate matched, even after widening</h3>
                  <p>
                    Try removing the budget or language filter, or turn auto-widening back on. If you
                    shared no issue yet, add a sentence about what happened.
                  </p>
                  <button type="button" className="btn btn-outline" onClick={() => setAutoRelax(true)}>
                    Turn auto-widening on
                  </button>
                </div>
              ) : (
                <div className="match-list">
                  {result.results.map((lawyer) => (
                    <MatchCard
                      key={lawyer.id}
                      lawyer={lawyer}
                      legalAid={result.legal_aid.legal_aid || result.filters_applied.max_fee === 0}
                      onShare={(selected) => setIntakeLawyer(selected)}
                    />
                  ))}
                </div>
              )}

              <div className="panel results-foot">
                <div className="results-foot-item">
                  <span className="foot-num">1</span>
                  <div>
                    <strong>Compare with reasons</strong>
                    <p>
                      Open a profile to see reviews, courts, working days and how the rating is built.
                    </p>
                  </div>
                </div>
                <div className="results-foot-item">
                  <span className="foot-num">2</span>
                  <div>
                    <strong>Share a structured intake</strong>
                    <p>
                      We prepare a short summary with your consent. In this demo it goes to a made-up
                      portal inbox and nowhere else.
                    </p>
                  </div>
                </div>
                <div className="results-foot-item">
                  <span className="foot-num">3</span>
                  <div>
                    <strong>Book &amp; pay into mock escrow</strong>
                    <p>
                      Choose a slot and pay by mock UPI. The fee is released to the advocate only after
                      the consultation is marked complete.
                    </p>
                  </div>
                </div>
              </div>
              <DisclaimerNote subtle />
            </div>
          )}

          {!result && !matching && !matchError && (
            <div className="pre-results">
              <div className="pre-results-illustration">
                <Icon name="scale" size={30} />
              </div>
              <h2>Your top 3 matches will appear here</h2>
              <p>
                You do not need to know any law. One sentence about what happened is enough to start —
                the classifier will do the rest, and you can refine the preferences before running it
                again.
              </p>
              <div className="pre-results-points">
                <span>
                  <Icon name="check" size={15} /> Purpose + confidence explained
                </span>
                <span>
                  <Icon name="check" size={15} /> Every point of the score justified
                </span>
                <span>
                  <Icon name="check" size={15} /> Legal aid &amp; pro-bono prioritised
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      <IntakeModal
        open={intakeLawyer !== null}
        onClose={() => setIntakeLawyer(null)}
        lawyer={
          intakeLawyer || {
            id: "",
            name: "",
            firm: "",
          }
        }
        defaults={{
          query: lastRun?.query || "",
          issueTags: lastRun?.issueTags || [],
          purpose: lastRun?.purpose ?? null,
          language: lastRun?.language ?? null,
          city: lastRun?.city ?? null,
        }}
      />

      <div className="match-bottom-links">
        <Link href="/lawyers" className="text-link">
          Browse all 37 advocates in the directory <Icon name="arrow-right" size={14} />
        </Link>
        <Link href="/ratings" className="text-link">
          See what clients are saying <Icon name="arrow-right" size={14} />
        </Link>
      </div>
    </div>
  );
}
