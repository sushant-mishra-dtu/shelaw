"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createIntake } from "@/features/lawyers/lib/api";
import { errorMessage, useTaxonomy } from "@/features/lawyers/lib/hooks";
import { saveIntakeContext } from "@/features/lawyers/lib/storage";
import type { IntakeResponse, PreferredMode, PurposeId, Urgency } from "@/features/lawyers/lib/types";
import { HelpFirst } from "./HelpFirst";
import { Icon } from "./Icons";
import { Modal } from "./Modal";
import { Pill, toneForUrgency, titleForStatus } from "./Pill";

interface IntakeLawyer {
  id: string;
  name: string;
  firm: string;
}

export interface IntakeDefaults {
  query?: string;
  issueTags?: string[];
  purpose?: PurposeId | null;
  language?: string | null;
  city?: string | null;
}

const MODES: { id: PreferredMode; label: string }[] = [
  { id: "whatsapp", label: "WhatsApp message" },
  { id: "phone", label: "Phone call" },
  { id: "video", label: "Video call" },
  { id: "in_person", label: "In person" },
];

export function IntakeModal({
  open,
  onClose,
  lawyer,
  defaults,
}: {
  open: boolean;
  onClose: () => void;
  lawyer: IntakeLawyer;
  defaults?: IntakeDefaults;
}) {
  const { taxonomy } = useTaxonomy();
  const [clientName, setClientName] = useState("");
  const [contact, setContact] = useState("");
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState("");
  const [city, setCity] = useState("");
  const [mode, setMode] = useState<PreferredMode>("whatsapp");
  const [preferredTime, setPreferredTime] = useState("");
  const [urgency, setUrgency] = useState<"" | Urgency>("");
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IntakeResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [simulated, setSimulated] = useState<"whatsapp" | "call" | null>(null);

  useEffect(() => {
    if (!open) return;
    setClientName("");
    setContact("");
    setQuery(defaults?.query || "");
    setLanguage(defaults?.language || "");
    setCity(defaults?.city || "");
    setMode("whatsapp");
    setPreferredTime("");
    setUrgency("");
    setMessage("");
    setConsent(false);
    setSubmitting(false);
    setError(null);
    setResult(null);
    setCopied(false);
    setSimulated(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lawyer.id]);

  async function handleSubmit() {
    setError(null);
    if (!consent) {
      setError("Please tick the consent box so the advocate knows you agreed to share your summary.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await createIntake(lawyer.id, {
        client_name: clientName.trim(),
        contact: contact.trim(),
        query: query.trim(),
        issue_tags: defaults?.issueTags || [],
        purpose: defaults?.purpose ?? null,
        language: language || null,
        city: city || null,
        urgency: urgency || null,
        preferred_mode: mode,
        preferred_time: preferredTime.trim(),
        message: message.trim(),
        consent: true,
      });
      setResult(response);
      saveIntakeContext({
        leadId: response.lead.id,
        lawyerId: lawyer.id,
        lawyerName: lawyer.name,
        clientName: clientName.trim(),
        contact: contact.trim(),
        query: query.trim(),
        issueTags: response.lead.issue_tags,
        purpose: response.lead.purpose,
        language: response.lead.language,
        city: response.lead.city,
        preferredMode: mode,
        preferredTime: preferredTime.trim(),
        message: message.trim(),
        createdAt: response.lead.created_at,
      });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function copySummary() {
    if (!result) return;
    const text = result.lead.summary_text;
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
    window.setTimeout(() => setCopied(false), 2200);
  }

  const languages = taxonomy?.languages || [];
  const cities = taxonomy?.cities || [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={result ? "Your intake summary is ready" : "Share a structured intake"}
      subtitle={`With ${lawyer.name} · ${lawyer.firm}`}
      size="lg"
    >
      {result ? (
        <div className="intake-success">
          {result.urgency === "high" && <HelpFirst />}
          <div className="alert alert-success">
            <Icon name="check" size={18} />
            <div>
              <strong>Intake {result.lead.id} is saved in {lawyer.name}&apos;s portal inbox.</strong>
              <p>
                This is a demo with made-up advocates. No WhatsApp message or call goes out, and this
                summary is deleted when the demo server stops.
              </p>
            </div>
          </div>

          <div className="intake-meta-row">
            <Pill tone="plum" icon={<Icon name="file" size={13} />}>
              {result.lead.id}
            </Pill>
            <Pill tone={toneForUrgency(result.urgency)}>Urgency: {result.urgency}</Pill>
            <Pill tone="neutral">Status: {titleForStatus(result.lead.status)}</Pill>
            {result.lead.issue_labels.map((label) => (
              <Pill key={label} tone="outline">
                {label}
              </Pill>
            ))}
          </div>

          <div className="summary-head">
            <span className="field-label">Structured summary to share</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={copySummary}>
              <Icon name={copied ? "check" : "copy"} size={15} />
              {copied ? "Copied" : "Copy summary"}
            </button>
          </div>
          <pre className="summary-box" aria-label="Structured intake summary">
            {result.lead.summary_text}
          </pre>

          <div className="share-actions">
            <button type="button" className="btn btn-whatsapp" onClick={() => setSimulated("whatsapp")}>
              <Icon name="whatsapp" size={18} />
              Share on WhatsApp (demo)
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setSimulated("call")}>
              <Icon name="phone" size={16} />
              Call (demo)
            </button>
            <Link
              className="btn btn-primary"
              href={`/booking?lawyer=${encodeURIComponent(lawyer.id)}&lead=${encodeURIComponent(result.lead.id)}`}
              onClick={onClose}
            >
              <Icon name="calendar" size={16} />
              Continue to booking
            </Link>
          </div>

          <p className="field-hint" role="status">
            {simulated === "whatsapp"
              ? `Demo only: in a real service, WhatsApp would now open with the summary above, addressed to ${lawyer.name}. Nothing was sent.`
              : simulated === "call"
                ? `Demo only: in a real service, your phone would now offer to call ${lawyer.name}. No call was made.`
                : "The lead is already in the advocate's demo portal inbox."}
          </p>
        </div>
      ) : (
        <div className="intake-form">
          <div className="form-grid two">
            <label className="field">
              <span className="field-label">
                Your name or alias <em>optional</em>
              </span>
              <input
                className="input"
                value={clientName}
                onChange={(event) => setClientName(event.target.value)}
                maxLength={80}
                placeholder="e.g. Priya (alias)"
              />
            </label>
            <label className="field">
              <span className="field-label">
                Phone / WhatsApp for reply <em>optional</em>
              </span>
              <input
                className="input"
                value={contact}
                onChange={(event) => setContact(event.target.value)}
                maxLength={60}
                placeholder="e.g. +91 98XXXXXX10"
              />
            </label>
          </div>

          <label className="field">
            <span className="field-label">Your story in your own words</span>
            <textarea
              className="textarea"
              rows={5}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              maxLength={4000}
              placeholder="Example: My husband beats me and my in-laws demand dowry. I want to file a complaint but I am scared."
            />
            <span className="field-hint">
              {query.length}/4000 characters · Only the first 600 characters are included in the
              summary. Edit out anything you do not want to share.
            </span>
          </label>

          <div className="form-grid two">
            <label className="field">
              <span className="field-label">Preferred language</span>
              <select className="select" value={language} onChange={(event) => setLanguage(event.target.value)}>
                <option value="">Not specified</option>
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Your city</span>
              <select className="select" value={city} onChange={(event) => setCity(event.target.value)}>
                <option value="">Not specified</option>
                {cities.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}, {c.state}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="form-grid three">
            <label className="field">
              <span className="field-label">How should they contact you?</span>
              <select
                className="select"
                value={mode}
                onChange={(event) => setMode(event.target.value as PreferredMode)}
              >
                {MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">
                Best time to talk <em>optional</em>
              </span>
              <input
                className="input"
                value={preferredTime}
                onChange={(event) => setPreferredTime(event.target.value)}
                maxLength={80}
                placeholder="e.g. Weekdays after 6 pm"
              />
            </label>
            <label className="field">
              <span className="field-label">Urgency</span>
              <select
                className="select"
                value={urgency}
                onChange={(event) => setUrgency(event.target.value as "" | Urgency)}
              >
                <option value="">Auto-detect from story</option>
                <option value="high">High — immediate safety concern</option>
                <option value="medium">Medium — soon</option>
                <option value="low">Low — exploring options</option>
              </select>
            </label>
          </div>

          <label className="field">
            <span className="field-label">
              Anything else the advocate should know? <em>optional</em>
            </span>
            <textarea
              className="textarea"
              rows={2}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              maxLength={1000}
              placeholder="e.g. Please call before visiting my home. I can share documents on WhatsApp."
            />
          </label>

          <label className="consent-row">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span>
              I consent to share this intake summary with <strong>{lawyer.name}</strong>. In this
              demo it goes only to a made-up portal inbox. I understand this is legal information, not legal
              advice.
            </span>
          </label>

          {error && (
            <div className="alert alert-error" role="alert">
              <Icon name="alert" size={18} />
              <div>{error}</div>
            </div>
          )}

          <div className="form-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={handleSubmit} disabled={submitting}>
              <Icon name="send" size={16} />
              {submitting ? "Creating summary..." : "Create intake summary"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
