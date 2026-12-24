"use client";

import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/features/lawyers/components/Avatar";
import { DisclaimerNote } from "@/features/lawyers/components/DisclaimerNote";
import { Icon, PurposeIcon } from "@/features/lawyers/components/Icons";
import { IntakeModal } from "@/features/lawyers/components/IntakeModal";
import { Pill } from "@/features/lawyers/components/Pill";
import { Stars } from "@/features/lawyers/components/Stars";
import { getLawyer } from "@/features/lawyers/lib/api";
import { formatDate, inr } from "@/features/lawyers/lib/format";
import { useAsync, useTaxonomy } from "@/features/lawyers/lib/hooks";
import type { Lawyer } from "@/features/lawyers/lib/types";

const MODE_ICON: Record<string, "video" | "phone" | "users"> = {
  video: "video",
  phone: "phone",
  in_person: "users",
};

function lawyerBadges(lawyer: Lawyer): { label: string; tone: "marigold" | "green" | "teal" | "plum" | "neutral" }[] {
  const badges: { label: string; tone: "marigold" | "green" | "teal" | "plum" | "neutral" }[] = [];
  if (lawyer.rating_avg >= 4.8 && lawyer.rating_count >= 5) badges.push({ label: "Top rated", tone: "marigold" });
  if (lawyer.fee_tier === "legal_aid") badges.push({ label: "Free legal aid", tone: "green" });
  else if (lawyer.accepts_pro_bono) badges.push({ label: "Accepts pro bono", tone: "teal" });
  if (lawyer.languages.length >= 4) badges.push({ label: "Multilingual", tone: "neutral" });
  if (lawyer.response_time_hours <= 2) badges.push({ label: "Quick responder", tone: "plum" });
  if (lawyer.years_experience >= 15) badges.push({ label: "Senior advocate", tone: "neutral" });
  return badges;
}

export function LawyerProfile({ lawyerId }: { lawyerId: string }) {
  const { taxonomy } = useTaxonomy();
  const { data, loading, error, reload } = useAsync(() => getLawyer(lawyerId), [lawyerId]);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);

  if (loading && !data) {
    return (
      <div className="container page-pad">
        <div className="skeleton skeleton-line w-30" />
        <div className="panel profile-skeleton">
          <div className="skeleton skeleton-avatar-lg" />
          <div className="skeleton-lines">
            <div className="skeleton skeleton-line w-40" />
            <div className="skeleton skeleton-line w-30" />
            <div className="skeleton skeleton-line w-70" />
          </div>
        </div>
        <div className="profile-grid">
          <div className="skeleton skeleton-block" />
          <div className="skeleton skeleton-block" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    const notFound = error.toLowerCase().includes("not found");
    return (
      <div className="container page-pad">
        <div className="empty-state">
          <span className="empty-icon">
            <Icon name={notFound ? "search" : "alert"} size={26} />
          </span>
          <h3>{notFound ? "We could not find that advocate" : "Could not load this profile"}</h3>
          <p>
            {notFound
              ? `No advocate exists with the id “${lawyerId}”. They may have been removed in a demo reset.`
              : error}
          </p>
          <div className="empty-actions">
            <Link href="/lawyers" className="btn btn-outline">
              Browse the directory
            </Link>
            {notFound ? (
              <Link href="/match" className="btn btn-primary">
                Find my top 3 matches
              </Link>
            ) : (
              <button type="button" className="btn btn-primary" onClick={reload}>
                Try again
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { lawyer, rating_summary: summary, reviews, rating_loop_note } = data;
  const badges = lawyerBadges(lawyer);
  const visibleReviews = showAllReviews ? reviews : reviews.slice(0, 6);
  const distKeys = ["5", "4", "3", "2", "1"];

  return (
    <div className="container page-pad profile-page">
      <div className="back-row">
        <Link href="/lawyers" className="text-link">
          <Icon name="arrow-left" size={15} /> All advocates
        </Link>
        <Link href="/match" className="text-link">
          Not sure who fits? Get matched <Icon name="arrow-right" size={15} />
        </Link>
      </div>

      <div className="profile-top-grid">
        <section className="panel profile-hero">
          <Avatar name={lawyer.name} seed={lawyer.id} size="xl" />
          <div className="profile-identity">
            <div className="profile-name-row">
              <h1 className="profile-name">{lawyer.name}</h1>
              {lawyer.verified && (
                <Pill tone="green" icon={<Icon name="verified" size={13} />}>
                  Verified (mock)
                </Pill>
              )}
            </div>
            <p className="profile-firm">
              {lawyer.firm} · {lawyer.city}, {lawyer.state}
            </p>
            <div className="profile-rating-row">
              <Stars rating={lawyer.rating_avg} count={lawyer.rating_count} size={17} showValue />
              <span className="dot-sep">·</span>
              <span>{lawyer.years_experience} years of practice</span>
              <span className="dot-sep">·</span>
              <span>{lawyer.cases_handled.toLocaleString("en-IN")} matters handled</span>
            </div>
            {badges.length > 0 && (
              <div className="profile-badges">
                {badges.map((badge) => (
                  <Pill key={badge.label} tone={badge.tone}>
                    {badge.label}
                  </Pill>
                ))}
              </div>
            )}
          </div>
        </section>

        <aside className="panel profile-action-card">
          <p className="panel-eyebrow">Consultation</p>
          <div className="profile-fee">
            {lawyer.consultation_fee === 0 ? (
              <>
                <strong className="fee-free">Free legal aid</strong>
                <span>No consultation fee for this advocate.</span>
              </>
            ) : (
              <>
                <strong>{inr(lawyer.consultation_fee)}</strong>
                <span>
                  per consultation · {lawyer.fee_tier_label}
                  {lawyer.accepts_pro_bono ? " · accepts pro bono (₹0 if you qualify for legal aid)" : ""}
                </span>
              </>
            )}
          </div>
          <div className="profile-action-buttons">
            <button type="button" className="btn btn-primary" onClick={() => setIntakeOpen(true)}>
              <Icon name="whatsapp" size={17} /> Share intake &amp; contact
            </button>
            <Link href={`/booking?lawyer=${encodeURIComponent(lawyer.id)}`} className="btn btn-marigold">
              <Icon name="calendar" size={16} /> Book consultation
            </Link>
          </div>
          <p className="field-hint">
            Intake summary is created only when you consent. This advocate is made up, so {lawyer.phone_display} is not a real number.
          </p>
        </aside>
      </div>

      <div className="fact-strip">
        <div className="fact-tile">
          <span className="fact-tile-icon">
            <Icon name="chat" size={18} />
          </span>
          <div>
            <strong>{lawyer.languages.length} languages</strong>
            <span>{lawyer.language_names.slice(0, 4).join(", ")}</span>
          </div>
        </div>
        <div className="fact-tile">
          <span className="fact-tile-icon">
            <Icon name="clock" size={18} />
          </span>
          <div>
            <strong>Replies in ~{lawyer.response_time_hours}h</strong>
            <span>Typical first response</span>
          </div>
        </div>
        <div className="fact-tile">
          <span className="fact-tile-icon">
            <Icon name="verified" size={18} />
          </span>
          <div>
            <strong>{lawyer.bar_council_state}</strong>
            <span>Reg. no. {lawyer.bar_reg_no}</span>
          </div>
        </div>
        <div className="fact-tile">
          <span className="fact-tile-icon">
            <Icon name="wallet" size={18} />
          </span>
          <div>
            <strong>{lawyer.fee_tier_label}</strong>
            <span>{lawyer.accepts_pro_bono ? "Accepts pro-bono matters" : "Paid consultations only"}</span>
          </div>
        </div>
      </div>

      <div className="profile-grid">
        <div className="profile-content">
          <section className="panel">
            <h2 className="panel-title">About {lawyer.name}</h2>
            <p className="profile-bio">{lawyer.bio}</p>

            <div className="profile-section">
              <h3 className="profile-subtitle">Practice areas</h3>
              <ul className="spec-list">
                {lawyer.specialties.map((specId, index) => {
                  const info = taxonomy?.specialties.find((spec) => spec.id === specId);
                  return (
                    <li key={specId}>
                      <span className={`spec-dot${index === 0 ? " is-primary" : ""}`} />
                      <div>
                        <strong>{info?.label || lawyer.specialty_labels[index] || specId}</strong>
                        {info?.description && <span>{info.description}</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="profile-section">
              <h3 className="profile-subtitle">Services offered</h3>
              <div className="service-grid">
                {lawyer.services.map((service) => {
                  const info = taxonomy?.purposes.find((purpose) => purpose.id === service);
                  return (
                    <div className={`service-chip purpose-bg-${service}`} key={service}>
                      <PurposeIcon purpose={service} size={18} />
                      <div>
                        <strong>{info?.short || service}</strong>
                        <span>{info?.description || ""}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="profile-two-col">
              <div className="profile-section">
                <h3 className="profile-subtitle">Courts &amp; forums</h3>
                <ul className="plain-list">
                  {lawyer.courts.map((court) => (
                    <li key={court}>
                      <Icon name="pin" size={15} /> {court}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="profile-section">
                <h3 className="profile-subtitle">Languages</h3>
                <div className="chip-cloud">
                  {lawyer.language_names.map((name) => (
                    <Pill key={name} tone="teal">
                      {name}
                    </Pill>
                  ))}
                </div>
              </div>
            </div>

            <div className="profile-section">
              <h3 className="profile-subtitle">Consultation options</h3>
              <div className="consult-grid">
                <div>
                  <span className="field-label">Modes available</span>
                  <div className="chip-cloud chip-cloud-tight">
                    {lawyer.consultation_modes.map((mode) => (
                      <Pill key={mode} tone="plum" icon={<Icon name={MODE_ICON[mode] || "phone"} size={13} />}>
                        {mode === "in_person" ? "In person" : mode === "video" ? "Video call" : "Phone call"}
                      </Pill>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="field-label">Working days</span>
                  <p className="inline-text">{lawyer.working_days.join(" · ")}</p>
                </div>
                <div>
                  <span className="field-label">Slots</span>
                  <div className="chip-cloud chip-cloud-tight">
                    {lawyer.slots.map((slot) => (
                      <Pill key={slot} tone="outline">
                        <Icon name="clock" size={12} /> {slot}
                      </Pill>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="panel" id="reviews">
            <div className="panel-head-row">
              <div>
                <h2 className="panel-title">Client reviews ({summary.count})</h2>
                <p className="panel-sub">
                  {summary.count > 0
                    ? `Showing the latest ${visibleReviews.length} of ${summary.count} reviews.`
                    : "No reviews yet. Be the first to share your experience."}
                </p>
              </div>
              <Link href={`/ratings?lawyer=${encodeURIComponent(lawyer.id)}`} className="btn btn-outline btn-sm">
                <Icon name="star" size={15} /> Write a review
              </Link>
            </div>

            {reviews.length === 0 ? (
              <p className="muted">This advocate has not been reviewed yet.</p>
            ) : (
              <div className="review-list">
                {visibleReviews.map((review) => (
                  <article className="review" key={review.id}>
                    <div className="review-head">
                      <Avatar name={review.reviewer_name || "Anonymous"} seed={`${lawyer.id}-${review.id}`} size="sm" />
                      <div className="review-who">
                        <strong>{review.reviewer_name || "Anonymous"}</strong>
                        <span>
                          {formatDate(review.created_at)}
                          {review.booking_id ? " · Verified consultation" : " · Demo review"}
                        </span>
                      </div>
                      <Stars rating={review.rating} size={14} />
                    </div>
                    {review.tags.length > 0 && (
                      <div className="chip-cloud chip-cloud-tight">
                        {review.tags.map((tag) => (
                          <Pill key={tag} tone="outline">
                            {tag}
                          </Pill>
                        ))}
                      </div>
                    )}
                    <p className="review-text">{review.review}</p>
                  </article>
                ))}
              </div>
            )}

            {reviews.length > 6 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowAllReviews((value) => !value)}
              >
                {showAllReviews ? "Show fewer reviews" : `Show all ${reviews.length} reviews`}
              </button>
            )}
          </section>
        </div>

        <aside className="profile-side">
          <section className="panel rating-summary-card">
            <p className="panel-eyebrow">Rating summary</p>
            <div className="rating-big">
              <strong>{summary.avg.toFixed(2)}</strong>
              <div>
                <Stars rating={summary.avg} size={17} />
                <span>{summary.count} client review{summary.count === 1 ? "" : "s"}</span>
              </div>
            </div>
            <div className="dist-list">
              {distKeys.map((star) => {
                const count = summary.distribution[star] || 0;
                const pct = summary.count ? (count / summary.count) * 100 : 0;
                return (
                  <div className="dist-row" key={star}>
                    <span className="dist-star">{star} ★</span>
                    <span className="dist-track">
                      <span className="dist-fill" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="dist-count">{count}</span>
                  </div>
                );
              })}
            </div>
            <div className="loop-note">
              <Icon name="refresh" size={16} />
              <p>{rating_loop_note}</p>
            </div>
          </section>

          <section className="panel">
            <p className="panel-eyebrow">How this profile scores</p>
            <ul className="score-factor-list">
              <li>
                <strong>35%</strong>
                <span>Specialty fit — practice areas vs the detected issues</span>
              </li>
              <li>
                <strong>15%</strong>
                <span>Purpose fit — the kind of help you need</span>
              </li>
              <li>
                <strong>15%</strong>
                <span>Language match — preferred language spoken</span>
              </li>
              <li>
                <strong>10%</strong>
                <span>Location — same city, or same state for partial credit</span>
              </li>
              <li>
                <strong>10%</strong>
                <span>Fee fit — within your budget, or free for legal-aid seekers</span>
              </li>
              <li>
                <strong>15%</strong>
                <span>Client rating — this {summary.avg.toFixed(2)} ★ average right now</span>
              </li>
            </ul>
            <Link href="/match" className="btn btn-outline btn-sm btn-block">
              <Icon name="sparkles" size={15} /> See the match score for my situation
            </Link>
          </section>
        </aside>
      </div>

      <DisclaimerNote subtle />

      <IntakeModal
        open={intakeOpen}
        onClose={() => setIntakeOpen(false)}
        lawyer={lawyer}
        defaults={{ query: "", language: null, city: lawyer.city, purpose: null }}
      />
    </div>
  );
}
