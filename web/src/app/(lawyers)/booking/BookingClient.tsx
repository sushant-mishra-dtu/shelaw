"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Avatar } from "@/features/lawyers/components/Avatar";
import { DisclaimerNote, PageHeader } from "@/features/lawyers/components/DisclaimerNote";
import { Icon, PurposeIcon, type IconName } from "@/features/lawyers/components/Icons";
import { Pill } from "@/features/lawyers/components/Pill";
import { Stars } from "@/features/lawyers/components/Stars";
import { cancelBooking, createBooking, getIntake, getLawyer, listLawyers, payBooking } from "@/features/lawyers/lib/api";
import { formatSlotDate, inr, upcomingDays } from "@/features/lawyers/lib/format";
import { errorMessage, useTaxonomy } from "@/features/lawyers/lib/hooks";
import {
  LAST_BOOKING_LAWYER_KEY,
  readIntakeContext,
  recall,
  remember,
  type IntakeContext,
} from "@/features/lawyers/lib/storage";
import type {
  BookingCreateResponse,
  ModeId,
  PayResponse,
  PurposeId,
} from "@/features/lawyers/lib/types";

const UPI_RE = /^[a-z0-9][a-z0-9._-]{1,49}@[a-z][a-z0-9]{1,30}$/;

const PURPOSE_OPTIONS: { id: PurposeId; label: string; hint: string }[] = [
  { id: "advisory", label: "Advisory", hint: "Understand rights and options" },
  { id: "mediation", label: "Mediation", hint: "Counselling or settlement" },
  { id: "filing", label: "Filing", hint: "Complaint, FIR or petition" },
  { id: "defense", label: "Defense", hint: "Respond to a case or arrest" },
];

const MODE_META: Record<ModeId, { label: string; icon: IconName; hint: string }> = {
  video: { label: "Video call", icon: "video", hint: "From anywhere" },
  phone: { label: "Phone call", icon: "phone", hint: "Simple voice call" },
  in_person: { label: "In person", icon: "users", hint: "At the advocate's office" },
};

const UPI_SUGGESTIONS = ["priya@okhdfcbank", "test.user@okaxis", "sneha@ybl"];

export function BookingClient() {
  const searchParams = useSearchParams();
  const { taxonomy } = useTaxonomy();

  const [initial] = useState(() => {
    const params = new URLSearchParams(searchParams ? searchParams.toString() : "");
    const stored = recall<string>(LAST_BOOKING_LAWYER_KEY, "");
    const lawyerParam = params.get("lawyer") || "";
    return {
      lawyerId: lawyerParam || stored,
      leadFromUrl: params.get("lead") || "",
      fromUrl: Boolean(lawyerParam),
    };
  });

  const [lawyerId, setLawyerId] = useState(initial.lawyerId);
  const [leadId, setLeadId] = useState("");
  const [step, setStep] = useState<"form" | "pay" | "success">("form");

  const [mode, setMode] = useState<ModeId | "">("");
  const [purpose, setPurpose] = useState<PurposeId>("advisory");
  const [slotDate, setSlotDate] = useState("");
  const [slotTime, setSlotTime] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [bookingData, setBookingData] = useState<BookingCreateResponse | null>(null);
  const [payResult, setPayResult] = useState<PayResponse | null>(null);
  const [upiId, setUpiId] = useState("");
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const [intakeCtx, setIntakeCtx] = useState<IntakeContext | null>(null);
  const [lawyer, setLawyer] = useState<Awaited<ReturnType<typeof getLawyer>>["lawyer"] | null>(null);
  const [profileLoading, setProfileLoading] = useState(Boolean(initial.lawyerId));
  const [profileError, setProfileError] = useState<string | null>(null);

  const [lawyers, setLawyers] = useState<Awaited<ReturnType<typeof listLawyers>>["items"]>([]);
  const [lawyersLoading, setLawyersLoading] = useState(true);
  const [lawyersError, setLawyersError] = useState<string | null>(null);

  // Load directory for the advocate picker.
  useEffect(() => {
    let alive = true;
    setLawyersLoading(true);
    listLawyers({ limit: 100 })
      .then((res) => {
        if (alive) {
          setLawyers(res.items);
          setLawyersError(null);
        }
      })
      .catch((error) => {
        if (alive) setLawyersError(errorMessage(error));
      })
      .finally(() => {
        if (alive) setLawyersLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Load the selected advocate and reset the form to sensible defaults.
  useEffect(() => {
    if (!lawyerId) {
      setLawyer(null);
      setProfileLoading(false);
      setProfileError(null);
      return;
    }
    let alive = true;
    setProfileLoading(true);
    setProfileError(null);
    getLawyer(lawyerId)
      .then((profile) => {
        if (!alive) return;
        const lw = profile.lawyer;
        setLawyer(lw);
        const ctx = readIntakeContext(lw.id);
        setIntakeCtx(ctx);
        setLeadId(ctx ? ctx.leadId : "");
        if (!ctx && initial.leadFromUrl) {
          getIntake(initial.leadFromUrl)
            .then((res) => {
              if (alive && res.lead.lawyer_id === lw.id) setLeadId(res.lead.id);
            })
            .catch(() => {
              /* intake link no longer valid - booking still works */
            });
        }
        const days = upcomingDays(lw.working_days, 8);
        setMode(lw.consultation_modes.includes("video") ? "video" : lw.consultation_modes[0] || "phone");
        setSlotDate(days[0]?.value || "");
        setSlotTime(lw.slots[0] || "");
        setPurpose(ctx?.purpose || "advisory");
        setNotes(ctx?.message || "");
        setStep("form");
        setBookingData(null);
        setPayResult(null);
        setFormError(null);
        setPayError(null);
        setNotice(null);
      })
      .catch((error) => {
        if (!alive) return;
        setLawyer(null);
        setProfileError(errorMessage(error));
      })
      .finally(() => {
        if (alive) setProfileLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lawyerId]);

  const days = useMemo(() => (lawyer ? upcomingDays(lawyer.working_days, 8) : []), [lawyer]);
  const fee = lawyer ? lawyer.consultation_fee : 0;
  const commissionRate = fee === 0 ? 0 : fee <= 1000 ? 0.12 : 0.15;
  const commissionAmount = Math.round(fee * commissionRate);
  const payout = fee - commissionAmount;
  const purposeLabel = (id: string) =>
    taxonomy?.purposes.find((item) => item.id === id)?.short || id.charAt(0).toUpperCase() + id.slice(1);

  function chooseLawyer(id: string) {
    setLawyerId(id);
    if (id) remember(LAST_BOOKING_LAWYER_KEY, id);
    setNotice(null);
    setFormError(null);
  }

  function backToForm() {
    setStep("form");
    setBookingData(null);
    setPayResult(null);
    setPayError(null);
    setUpiId("");
    setSimulateFailure(false);
  }

  async function handleCreateBooking() {
    if (!lawyer) return;
    if (!mode || !slotDate || !slotTime) {
      setFormError("Please choose a consultation mode, a date and a time slot.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    setNotice(null);
    try {
      const response = await createBooking({
        lawyer_id: lawyer.id,
        lead_id: leadId || null,
        slot_date: slotDate,
        slot_time: slotTime,
        mode,
        purpose,
        notes: notes.trim(),
      });
      setBookingData(response);
      remember(LAST_BOOKING_LAWYER_KEY, lawyer.id);
      setPayError(null);
      setUpiId("");
      setSimulateFailure(false);
      setStep(response.payment_required ? "pay" : "success");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePay() {
    if (!bookingData) return;
    const cleaned = upiId.trim().toLowerCase();
    if (!UPI_RE.test(cleaned)) {
      setPayError("Enter a valid UPI ID like name@bank — for example priya@okhdfcbank.");
      return;
    }
    setPaying(true);
    setPayError(null);
    try {
      const response = await payBooking(bookingData.booking.id, {
        upi_id: cleaned,
        simulate_failure: simulateFailure,
      });
      if (response.status === "failed") {
        setBookingData({ ...bookingData, booking: response.booking });
        setPayError(
          "Mock UPI collect failed. No money was debited and your booking is still payable — the failure switch has been turned off, so you can retry.",
        );
        setSimulateFailure(false);
        return;
      }
      setPayResult(response);
      setBookingData({ ...bookingData, booking: response.booking });
      setStep("success");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      setPayError(errorMessage(error));
    } finally {
      setPaying(false);
    }
  }

  async function handleCancel() {
    if (!bookingData) return;
    setCancelling(true);
    setPayError(null);
    try {
      const response = await cancelBooking(bookingData.booking.id);
      backToForm();
      setNotice(response.message || "Booking cancelled. No money moved.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      setPayError(errorMessage(error));
    } finally {
      setCancelling(false);
    }
  }

  const activeStep = step === "form" ? 0 : step === "pay" ? 1 : 2;
  const linkedLead = leadId && intakeCtx && intakeCtx.lawyerId === lawyerId ? intakeCtx : null;

  return (
    <div className="container page-pad booking-page">
      <PageHeader
        eyebrow="Feature 27 · Booking, mock UPI & escrow"
        title="Book a consultation"
        lead="Choose a slot with a verified advocate, hold the consultation fee in mock escrow by UPI, and release it only after the consultation is completed. Platform commission is 12% up to ₹1,000, 15% above ₹1,000, and 0% on free legal aid."
      />

      <ol className="stepper" aria-label="Booking steps">
        {["Choose slot", "Mock UPI payment", "Confirmed"].map((label, index) => (
          <li
            key={label}
            className={`stepper-item${index === activeStep ? " is-active" : ""}${index < activeStep ? " is-done" : ""}`}
            aria-current={index === activeStep ? "step" : undefined}
          >
            <span className="stepper-num">{index < activeStep ? <Icon name="check" size={14} /> : index + 1}</span>
            <span>{label}</span>
          </li>
        ))}
      </ol>

      {notice && (
        <div className="alert alert-info" role="status">
          <Icon name="info" size={18} />
          <div>{notice}</div>
        </div>
      )}

      {/* ---------------------- No valid advocate selected ---------------------- */}
      {(!lawyerId || (!lawyer && !profileLoading && profileError)) && (
        <section className="panel picker-panel">
          <span className="picker-icon">
            <Icon name="briefcase" size={26} />
          </span>
          <h2>Who would you like to book?</h2>
          <p className="picker-lead">
            Pick one of the verified advocates below. Not sure who fits?{" "}
            <Link href="/match" className="text-link">
              Run the matcher first
            </Link>{" "}
            to see explained top 3 scores.
          </p>
          {profileError && (
            <div className="alert alert-warning" role="alert">
              <Icon name="alert" size={18} />
              <div>{profileError}</div>
            </div>
          )}
          {lawyersError && (
            <div className="alert alert-error" role="alert">
              <Icon name="alert" size={18} />
              <div>
                {lawyersError}{" "}
                <button type="button" className="text-btn" onClick={() => window.location.reload()}>
                  Retry
                </button>
              </div>
            </div>
          )}
          {lawyersLoading ? (
            <div className="skeleton skeleton-block" />
          ) : (
            <label className="field picker-field">
              <span className="field-label">Choose an advocate</span>
              <select
                className="select select-lg"
                value=""
                onChange={(event) => chooseLawyer(event.target.value)}
              >
                <option value="">Select an advocate…</option>
                {lawyers.map((lw) => (
                  <option key={lw.id} value={lw.id}>
                    {lw.name} — {lw.city} — {lw.consultation_fee === 0 ? "Free legal aid" : `${inr(lw.consultation_fee)} consultation`} — {lw.rating_avg.toFixed(2)}★
                  </option>
                ))}
              </select>
            </label>
          )}
        </section>
      )}

      {lawyerId && profileLoading && !lawyer && (
        <div className="panel">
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

      {/* ----------------------------- Step: form ----------------------------- */}
      {lawyer && step === "form" && (
        <div className="booking-grid">
          <div className="booking-main">
            <section className="panel">
              <div className="booking-lawyer-row">
                <Avatar name={lawyer.name} seed={lawyer.id} size="md" />
                <div className="booking-lawyer-info">
                  <Link href={`/lawyers/${lawyer.id}`} className="booking-lawyer-name">
                    {lawyer.name}
                  </Link>
                  <span>
                    {lawyer.firm} · {lawyer.city}, {lawyer.state}
                  </span>
                  <Stars rating={lawyer.rating_avg} count={lawyer.rating_count} size={13} />
                </div>
                <Pill tone="green" icon={<Icon name="verified" size={12} />}>
                  Verified (mock)
                </Pill>
                <button type="button" className="text-btn booking-change" onClick={() => chooseLawyer("")}>
                  Change advocate
                </button>
              </div>

              {linkedLead && (
                <div className="lead-banner">
                  <Icon name="file" size={18} />
                  <div>
                    <strong>Linked to intake {linkedLead.leadId}</strong>
                    <span>
                      {purposeLabel(linkedLead.purpose)}
                      {linkedLead.issueTags.length > 0
                        ? ` · ${linkedLead.issueTags
                            .map((tag) => taxonomy?.issues.find((issue) => issue.id === tag)?.short || tag)
                            .join(", ")}`
                        : ""}
                      {linkedLead.clientName ? ` · for ${linkedLead.clientName}` : ""}
                    </span>
                  </div>
                </div>
              )}

              <div className="booking-section">
                <h3 className="booking-section-title">
                  <span className="minus-step">1</span> What is this consultation for?
                </h3>
                <div className="choice-grid">
                  {PURPOSE_OPTIONS.map((option) => (
                    <button
                      type="button"
                      key={option.id}
                      className={`choice-card${purpose === option.id ? " is-selected" : ""}`}
                      aria-pressed={purpose === option.id}
                      onClick={() => setPurpose(option.id)}
                    >
                      <PurposeIcon purpose={option.id} size={19} />
                      <strong>{option.label}</strong>
                      <span>{option.hint}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="booking-section">
                <h3 className="booking-section-title">
                  <span className="minus-step">2</span> How would you like to meet?
                </h3>
                <div className="choice-row">
                  {lawyer.consultation_modes.map((item) => {
                    const meta = MODE_META[item];
                    return (
                      <button
                        type="button"
                        key={item}
                        className={`choice-pill${mode === item ? " is-selected" : ""}`}
                        aria-pressed={mode === item}
                        onClick={() => setMode(item)}
                      >
                        <Icon name={meta.icon} size={17} />
                        <span>
                          <strong>{meta.label}</strong>
                          <em>{meta.hint}</em>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="field-hint">
                  Only the modes this advocate offers are shown. Working days: {lawyer.working_days.join(", ")}.
                </p>
              </div>

              <div className="booking-section">
                <h3 className="booking-section-title">
                  <span className="minus-step">3</span> Pick a date
                </h3>
                <div className="day-grid">
                  {days.map((day) => (
                    <button
                      type="button"
                      key={day.value}
                      className={`day-btn${slotDate === day.value ? " is-selected" : ""}`}
                      aria-pressed={slotDate === day.value}
                      onClick={() => setSlotDate(day.value)}
                    >
                      <span className="day-weekday">{day.weekday}</span>
                      <span className="day-number">{day.day}</span>
                      <span className="day-month">{day.month}</span>
                    </button>
                  ))}
                </div>
                <p className="field-hint">
                  Showing the next {days.length} days that fall on the advocate&apos;s working days.
                </p>
              </div>

              <div className="booking-section">
                <h3 className="booking-section-title">
                  <span className="minus-step">4</span> Pick a time slot
                </h3>
                <div className="slot-grid">
                  {lawyer.slots.map((slot) => (
                    <button
                      type="button"
                      key={slot}
                      className={`slot-btn${slotTime === slot ? " is-selected" : ""}`}
                      aria-pressed={slotTime === slot}
                      onClick={() => setSlotTime(slot)}
                    >
                      <Icon name="clock" size={15} /> {slot}
                    </button>
                  ))}
                </div>
              </div>

              <div className="booking-section">
                <label className="field">
                  <span className="field-label">
                    Notes for the advocate <em>optional</em>
                  </span>
                  <textarea
                    className="textarea"
                    rows={3}
                    maxLength={500}
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Anything the advocate should know before the consultation?"
                  />
                  <span className="field-hint">{notes.length}/500 characters</span>
                </label>
              </div>

              {formError && (
                <div className="alert alert-error" role="alert">
                  <Icon name="alert" size={18} />
                  <div>{formError}</div>
                </div>
              )}

              <div className="form-actions">
                <Link href="/match" className="btn btn-ghost">
                  <Icon name="arrow-left" size={16} /> Back to matches
                </Link>
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => void handleCreateBooking()}
                  disabled={submitting}
                >
                  {submitting ? (
                    "Creating booking..."
                  ) : fee === 0 ? (
                    <>
                      <Icon name="check" size={18} /> Confirm free booking
                    </>
                  ) : (
                    <>
                      <Icon name="lock" size={17} /> Continue to mock UPI payment · {inr(fee)}
                    </>
                  )}
                </button>
              </div>
            </section>
          </div>

          <aside className="booking-side">
            <section className="panel summary-card">
              <p className="panel-eyebrow">Booking summary</p>
              <dl className="summary-list">
                <div>
                  <dt>Advocate</dt>
                  <dd>{lawyer.name}</dd>
                </div>
                <div>
                  <dt>Date</dt>
                  <dd>{slotDate ? formatSlotDate(slotDate) : "Not selected"}</dd>
                </div>
                <div>
                  <dt>Time</dt>
                  <dd>{slotTime || "Not selected"}</dd>
                </div>
                <div>
                  <dt>Mode</dt>
                  <dd>{mode ? MODE_META[mode].label : "Not selected"}</dd>
                </div>
                <div>
                  <dt>Purpose</dt>
                  <dd>{purposeLabel(purpose)}</dd>
                </div>
              </dl>
              <hr className="summary-divider" />
              <dl className="summary-list summary-money">
                <div>
                  <dt>Consultation fee</dt>
                  <dd>{fee === 0 ? "Free legal aid" : inr(fee)}</dd>
                </div>
                <div>
                  <dt>Platform commission {fee > 0 ? `(${Math.round(commissionRate * 100)}%)` : "(0%)"}</dt>
                  <dd>{fee === 0 ? "—" : `${inr(commissionAmount)}`}</dd>
                </div>
                <div className="summary-sub">
                  <dt>Deducted from the advocate&apos;s fee</dt>
                  <dd />
                </div>
                <div>
                  <dt>Advocate receives on release</dt>
                  <dd>{fee === 0 ? "—" : inr(payout)}</dd>
                </div>
              </dl>
              <div className="summary-total">
                <span>You pay today</span>
                <strong>{fee === 0 ? "₹0" : inr(fee)}</strong>
              </div>
              <ul className="escrow-points">
                <li>
                  <Icon name="lock" size={15} />
                  <span>Paid into mock escrow — the advocate is not paid yet.</span>
                </li>
                <li>
                  <Icon name="check" size={15} />
                  <span>Escrow releases only when the consultation is marked complete.</span>
                </li>
                <li>
                  <Icon name="refresh" size={15} />
                  <span>Cancel before completion for a full mock refund.</span>
                </li>
              </ul>
              {fee === 0 && (
                <p className="field-hint">
                  This advocate charges no consultation fee, so no payment step is needed — the booking
                  is confirmed immediately.
                </p>
              )}
            </section>
          </aside>
        </div>
      )}

      {/* ----------------------------- Step: pay ------------------------------ */}
      {lawyer && step === "pay" && bookingData && (
        <div className="booking-grid">
          <div className="booking-main">
            <section className="panel pay-panel">
              <div className="pay-head">
                <div>
                  <p className="panel-eyebrow">Step 2 · Mock UPI collect</p>
                  <h2 className="panel-title">Pay {inr(bookingData.booking.fee)} into escrow</h2>
                  <p className="panel-sub">
                    Booking <strong>{bookingData.booking.id}</strong> · {formatSlotDate(bookingData.booking.slot_date)} at{" "}
                    {bookingData.booking.slot_time} · {MODE_META[bookingData.booking.mode].label}
                  </p>
                </div>
                <Pill tone="marigold" icon={<Icon name="sparkles" size={13} />}>
                  Mock · no real money moves
                </Pill>
              </div>

              {payError && (
                <div className="alert alert-error" role="alert">
                  <Icon name="alert" size={18} />
                  <div>
                    <strong>{bookingData.booking.payment_status === "failed" ? "Payment failed" : "Payment error"}</strong>
                    <p>{payError}</p>
                  </div>
                </div>
              )}

              <div className="upi-box">
                <label className="field">
                  <span className="field-label">Your UPI ID</span>
                  <span className="upi-input-wrap">
                    <Icon name="wallet" size={18} />
                    <input
                      className="input upi-input"
                      value={upiId}
                      onChange={(event) => setUpiId(event.target.value)}
                      placeholder="priya@okhdfcbank"
                      autoComplete="off"
                      spellCheck={false}
                      aria-describedby="upi-help"
                    />
                  </span>
                  <span className="field-hint" id="upi-help">
                    Format: name@bank. This is a simulated collect request — no UPI PIN is asked and no
                    real payment network is contacted.
                  </span>
                </label>
                <div className="upi-suggest">
                  <span className="example-label">Demo UPI IDs:</span>
                  {UPI_SUGGESTIONS.map((suggestion) => (
                    <button
                      type="button"
                      key={suggestion}
                      className="chip-btn"
                      onClick={() => setUpiId(suggestion)}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>

              <label className="demo-switch">
                <input
                  type="checkbox"
                  checked={simulateFailure}
                  onChange={(event) => setSimulateFailure(event.target.checked)}
                />
                <span>
                  <strong>Simulate a failed UPI payment</strong>
                  <em>
                    Demo switch: records a failed attempt with nothing debited, then lets you retry the
                    same booking.
                  </em>
                </span>
              </label>

              <div className="pay-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-lg btn-pay"
                  onClick={() => void handlePay()}
                  disabled={paying}
                >
                  <Icon name="lock" size={17} />
                  {paying ? "Processing mock UPI collect…" : `Pay ${inr(bookingData.booking.fee)} (mock UPI)`}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost danger-text"
                  onClick={() => void handleCancel()}
                  disabled={cancelling || paying}
                >
                  {cancelling ? "Cancelling…" : "Cancel booking"}
                </button>
              </div>
              <p className="field-hint">
                Cancelling before payment is free. Amounts shown include the platform commission that
                will be deducted from the advocate&apos;s payout when escrow releases.
              </p>
            </section>
          </div>

          <aside className="booking-side">
            <section className="panel summary-card">
              <p className="panel-eyebrow">What you are paying</p>
              <dl className="summary-list">
                <div>
                  <dt>Advocate</dt>
                  <dd>{lawyer.name}</dd>
                </div>
                <div>
                  <dt>Date &amp; time</dt>
                  <dd>
                    {formatSlotDate(bookingData.booking.slot_date)} · {bookingData.booking.slot_time}
                  </dd>
                </div>
                <div>
                  <dt>Mode</dt>
                  <dd>{MODE_META[bookingData.booking.mode].label}</dd>
                </div>
                <div>
                  <dt>Purpose</dt>
                  <dd>{purposeLabel(bookingData.booking.purpose)}</dd>
                </div>
              </dl>
              <hr className="summary-divider" />
              <dl className="summary-list summary-money">
                <div>
                  <dt>Consultation fee</dt>
                  <dd>{inr(bookingData.booking.fee)}</dd>
                </div>
                <div>
                  <dt>Platform commission ({Math.round(bookingData.booking.commission_percent)}%)</dt>
                  <dd>{inr(bookingData.booking.commission_amount)}</dd>
                </div>
                <div>
                  <dt>Advocate receives on release</dt>
                  <dd>{inr(bookingData.booking.lawyer_payout)}</dd>
                </div>
              </dl>
              <div className="summary-total">
                <span>Held in escrow today</span>
                <strong>{inr(bookingData.booking.fee)}</strong>
              </div>
              <ol className="mini-timeline">
                <li>
                  <span>1</span>
                  <p>You pay — the fee sits in mock escrow.</p>
                </li>
                <li>
                  <span>2</span>
                  <p>Consultation happens on {formatSlotDate(bookingData.booking.slot_date)}.</p>
                </li>
                <li>
                  <span>3</span>
                  <p>Advocate marks complete → {inr(bookingData.booking.lawyer_payout)} is released to them.</p>
                </li>
              </ol>
            </section>
          </aside>
        </div>
      )}

      {/* ---------------------------- Step: success ---------------------------- */}
      {lawyer && step === "success" && bookingData && (
        <section className="panel success-card">
          <div className="success-icon">
            <Icon name="check" size={34} strokeWidth={2.2} />
          </div>
          <h2 className="success-title">
            {payResult ? "Payment received — held in escrow" : "Booking confirmed — no payment needed"}
          </h2>
          <p className="success-lead">{payResult ? payResult.message : bookingData.next_step}</p>

          <div className="receipt-grid">
            <div className="receipt-block">
              <p className="panel-eyebrow">Booking</p>
              <dl className="summary-list">
                <div>
                  <dt>Booking ID</dt>
                  <dd>{bookingData.booking.id}</dd>
                </div>
                <div>
                  <dt>Advocate</dt>
                  <dd>{lawyer.name}</dd>
                </div>
                <div>
                  <dt>Date &amp; time</dt>
                  <dd>
                    {formatSlotDate(bookingData.booking.slot_date)} · {bookingData.booking.slot_time}
                  </dd>
                </div>
                <div>
                  <dt>Mode</dt>
                  <dd>{MODE_META[bookingData.booking.mode].label}</dd>
                </div>
                <div>
                  <dt>Purpose</dt>
                  <dd>{purposeLabel(bookingData.booking.purpose)}</dd>
                </div>
                {bookingData.booking.lead_id && (
                  <div>
                    <dt>Linked intake</dt>
                    <dd>{bookingData.booking.lead_id}</dd>
                  </div>
                )}
              </dl>
            </div>
            <div className="receipt-block">
              <p className="panel-eyebrow">{payResult ? "Mock UPI receipt" : "Payment"}</p>
              {payResult && payResult.receipt ? (
                <dl className="summary-list">
                  <div>
                    <dt>Transaction ref</dt>
                    <dd className="mono">{payResult.receipt.txn_ref}</dd>
                  </div>
                  <div>
                    <dt>UPI ID</dt>
                    <dd>{payResult.receipt.upi_id}</dd>
                  </div>
                  <div>
                    <dt>Amount paid</dt>
                    <dd>{inr(payResult.receipt.amount_paid)}</dd>
                  </div>
                  <div>
                    <dt>Held in escrow</dt>
                    <dd>{inr(payResult.receipt.held_in_escrow)}</dd>
                  </div>
                  <div>
                    <dt>Commission on release</dt>
                    <dd>{inr(payResult.receipt.platform_commission_on_release)}</dd>
                  </div>
                  <div>
                    <dt>Advocate payout on release</dt>
                    <dd>{inr(payResult.receipt.advocate_payout_on_release)}</dd>
                  </div>
                  <div>
                    <dt>Payment mode</dt>
                    <dd>{payResult.receipt.payment_mode}</dd>
                  </div>
                </dl>
              ) : (
                <dl className="summary-list">
                  <div>
                    <dt>Consultation fee</dt>
                    <dd>₹0 · free legal aid</dd>
                  </div>
                  <div>
                    <dt>Payment status</dt>
                    <dd>No payment needed</dd>
                  </div>
                  <div>
                    <dt>Booking status</dt>
                    <dd>Confirmed</dd>
                  </div>
                  <div>
                    <dt>Platform commission</dt>
                    <dd>₹0 (0% on free legal aid)</dd>
                  </div>
                </dl>
              )}
            </div>
          </div>

          <div className="escrow-flow">
            <div className="escrow-flow-step is-done">
              <span className="escrow-flow-dot">
                <Icon name="check" size={14} />
              </span>
              <div>
                <strong>{payResult ? "Paid into escrow" : "Confirmed without payment"}</strong>
                <span>
                  {payResult
                    ? `${inr(bookingData.booking.fee)} held in mock escrow for ${lawyer.name}.`
                    : "This advocate charges no consultation fee."}
                </span>
              </div>
            </div>
            <div className="escrow-flow-step">
              <span className="escrow-flow-dot">2</span>
              <div>
                <strong>Consultation on {formatSlotDate(bookingData.booking.slot_date)}</strong>
                <span>Your slot is reserved with {lawyer.name}.</span>
              </div>
            </div>
            <div className="escrow-flow-step">
              <span className="escrow-flow-dot">3</span>
              <div>
                <strong>Escrow release &amp; review</strong>
                <span>
                  {bookingData.booking.fee > 0
                    ? `When marked complete, ${inr(bookingData.booking.lawyer_payout)} is released to the advocate and ${inr(bookingData.booking.commission_amount)} is platform commission.`
                    : "When marked complete, you can rate the consultation and feed the matching loop."}
                </span>
              </div>
            </div>
          </div>

          <div className="alert alert-info">
            <Icon name="info" size={18} />
            <div>
              <strong>Demo shortcut:</strong> you do not need to wait for the appointment date. Mark the
              consultation complete in the lawyer portal to release escrow, then rate it on the reviews
              page — the rating immediately changes the advocate&apos;s match score.
            </div>
          </div>

          <div className="success-actions">
            <Link
              href={`/portal/lawyer?lawyer=${encodeURIComponent(lawyer.id)}&tab=bookings`}
              className="btn btn-primary btn-lg"
            >
              <Icon name="briefcase" size={17} /> Open lawyer portal to mark complete
            </Link>
            <Link
              href={`/ratings?lawyer=${encodeURIComponent(lawyer.id)}&booking=${encodeURIComponent(bookingData.booking.id)}`}
              className="btn btn-outline btn-lg"
            >
              <Icon name="star" size={16} /> Rate this consultation
            </Link>
            <button type="button" className="btn btn-ghost btn-lg" onClick={backToForm}>
              <Icon name="calendar" size={16} /> Book another slot
            </button>
          </div>
          <p className="field-hint success-hint">
            Rating with a booking unlocks once the booking status is “completed”. Until then the
            reviews page will explain what is still pending.
          </p>
        </section>
      )}

      <DisclaimerNote subtle />
    </div>
  );
}
