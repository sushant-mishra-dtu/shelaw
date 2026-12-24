"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "@/features/lawyers/components/Avatar";
import { DisclaimerNote, PageHeader } from "@/features/lawyers/components/DisclaimerNote";
import { Icon } from "@/features/lawyers/components/Icons";
import { Pill, toneForStatus, titleForStatus } from "@/features/lawyers/components/Pill";
import { Stars } from "@/features/lawyers/components/Stars";
import {
  createRating,
  getBooking,
  getRecentRatings,
  listBookings,
  listLawyers,
} from "@/features/lawyers/lib/api";
import { formatAge, formatDate, formatSlotDate, inr, ratingLabel } from "@/features/lawyers/lib/format";
import { errorMessage } from "@/features/lawyers/lib/hooks";
import type { Booking, Lawyer, Rating, RatingResponse } from "@/features/lawyers/lib/types";

const QUICK_TAGS = [
  "Clear explanation",
  "Empathetic & patient",
  "Responded on time",
  "Practical next steps",
  "Confident in court",
  "Slow follow-up",
  "Hard to reach",
  "Would recommend",
];

const MAX_TAGS = 5;

interface BookingNotice {
  id: string;
  status: string;
  lawyerId: string;
}

export function RatingsClient() {
  const searchParams = useSearchParams();

  const [initial] = useState(() => {
    const params = new URLSearchParams(searchParams ? searchParams.toString() : "");
    return {
      lawyer: params.get("lawyer") || "",
      booking: params.get("booking") || "",
    };
  });

  const [lawyers, setLawyers] = useState<Lawyer[]>([]);
  const [lawyersLoading, setLawyersLoading] = useState(true);
  const [lawyersError, setLawyersError] = useState<string | null>(null);

  const [selectedLawyerId, setSelectedLawyerId] = useState(initial.lawyer);
  const [requestedBookingId, setRequestedBookingId] = useState(initial.booking);
  const [selectedBookingId, setSelectedBookingId] = useState("");
  const [completedBookings, setCompletedBookings] = useState<Booking[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingNotice, setBookingNotice] = useState<BookingNotice | null>(null);

  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [review, setReview] = useState("");
  const [reviewerName, setReviewerName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RatingResponse | null>(null);

  const [recent, setRecent] = useState<Rating[]>([]);
  const [recentLoading, setRecentLoading] = useState(true);
  const [recentError, setRecentError] = useState<string | null>(null);
  const [recentTick, setRecentTick] = useState(0);

  // Load the advocate list for the picker.
  useEffect(() => {
    let alive = true;
    listLawyers({ limit: 100 })
      .then((res) => {
        if (alive) {
          setLawyers(res.items);
          setLawyersError(null);
        }
      })
      .catch((err) => {
        if (alive) setLawyersError(errorMessage(err));
      })
      .finally(() => {
        if (alive) setLawyersLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Validate an incoming booking link (from the booking success screen).
  useEffect(() => {
    if (!initial.booking) return;
    let alive = true;
    getBooking(initial.booking)
      .then((res) => {
        if (!alive) return;
        const booking = res.booking;
        if (!selectedLawyerId) setSelectedLawyerId(booking.lawyer_id);
        if (booking.status !== "completed") {
          setBookingNotice({ id: booking.id, status: booking.status, lawyerId: booking.lawyer_id });
        }
      })
      .catch(() => {
        /* ignore an invalid booking link: the user can still pick a completed one */
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Completed bookings for the selected advocate.
  useEffect(() => {
    if (!selectedLawyerId) {
      setCompletedBookings([]);
      setSelectedBookingId("");
      return;
    }
    let alive = true;
    setBookingsLoading(true);
    listBookings({ lawyer_id: selectedLawyerId, status: "completed", limit: 50 })
      .then((res) => {
        if (!alive) return;
        setCompletedBookings(res.items);
        setSelectedBookingId((current) =>
          current && res.items.some((booking) => booking.id === current) ? current : "",
        );
      })
      .catch(() => {
        if (alive) setCompletedBookings([]);
      })
      .finally(() => {
        if (alive) setBookingsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedLawyerId]);

  // Auto-select the requested booking once it appears among completed ones.
  useEffect(() => {
    if (!requestedBookingId) return;
    if (completedBookings.some((booking) => booking.id === requestedBookingId)) {
      setSelectedBookingId(requestedBookingId);
      setBookingNotice(null);
    }
  }, [completedBookings, requestedBookingId]);

  // Recent reviews feed.
  useEffect(() => {
    let alive = true;
    setRecentLoading(true);
    getRecentRatings(9)
      .then((res) => {
        if (alive) {
          setRecent(res.items);
          setRecentError(null);
        }
      })
      .catch((err) => {
        if (alive) setRecentError(errorMessage(err));
      })
      .finally(() => {
        if (alive) setRecentLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [recentTick]);

  const selectedLawyer = lawyers.find((lawyer) => lawyer.id === selectedLawyerId) || null;
  const pickerLawyers = lawyers.length > 0 ? lawyers : [];
  const displayRating = hoverRating || rating;

  function pickLawyer(id: string) {
    setSelectedLawyerId(id);
    setRequestedBookingId("");
    setBookingNotice(null);
    setSelectedBookingId("");
    setError(null);
    setResult(null);
  }

  function toggleTag(tag: string) {
    setTags((current) => {
      if (current.includes(tag)) return current.filter((item) => item !== tag);
      if (current.length >= MAX_TAGS) return current;
      return [...current, tag];
    });
  }

  function resetForm() {
    setResult(null);
    setRating(0);
    setHoverRating(0);
    setTags([]);
    setReview("");
    setReviewerName("");
    setError(null);
    setSelectedBookingId("");
    setRequestedBookingId("");
    setRecentTick((tick) => tick + 1);
  }

  async function handleSubmit() {
    setError(null);
    if (!selectedLawyerId) {
      setError("Choose the advocate you want to review first.");
      return;
    }
    if (rating < 1) {
      setError("Pick a star rating from 1 to 5.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await createRating({
        lawyer_id: selectedLawyerId,
        booking_id: selectedBookingId || null,
        rating,
        review: review.trim(),
        tags,
        reviewer_name: reviewerName.trim(),
      });
      setResult(response);
      setRecentTick((tick) => tick + 1);
      setBookingNotice(null);
      // Refresh the lawyer list so the picker shows the new aggregate.
      listLawyers({ limit: 100 })
        .then((res) => setLawyers(res.items))
        .catch(() => {
          /* non-critical */
        });
      if (selectedLawyerId) {
        listBookings({ lawyer_id: selectedLawyerId, status: "completed", limit: 50 })
          .then((res) => setCompletedBookings(res.items))
          .catch(() => {
            /* non-critical */
          });
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="container page-pad ratings-page">
      <PageHeader
        eyebrow="Feature 25 · Ratings loop"
        title="Reviews that change the match"
        lead="Every rating updates the advocate's average immediately. Because client rating is 15% of the match score, a new review can change tomorrow's top 3 — try it on your own booking."
        actions={
          <Link href="/match" className="btn btn-outline">
            <Icon name="sparkles" size={16} /> Run a match
          </Link>
        }
      />

      <div className="ratings-grid">
        <div className="ratings-main">
          {result ? (
            <section className="panel rating-result">
              <span className="success-icon success-icon-sm">
                <Icon name="check" size={26} strokeWidth={2.2} />
              </span>
              <p className="panel-eyebrow">Review submitted</p>
              <h2 className="panel-title">{result.message}</h2>
              <div className="result-stars">
                <Stars rating={result.rating.rating} size={22} />
                <span>{ratingLabel(result.rating.rating)}</span>
              </div>
              {result.rating.review && <p className="result-review">“{result.rating.review}”</p>}
              {result.rating.tags.length > 0 && (
                <div className="chip-cloud chip-cloud-tight">
                  {result.rating.tags.map((tag) => (
                    <Pill key={tag} tone="outline">
                      {tag}
                    </Pill>
                  ))}
                </div>
              )}

              <div className="aggregate-box">
                <p className="panel-eyebrow">Aggregate update · {result.lawyer.name}</p>
                <div className="aggregate-change">
                  <div className="aggregate-side">
                    <span className="aggregate-label">Before</span>
                    <strong>{result.aggregate_change.before_avg.toFixed(2)}</strong>
                    <span className="aggregate-count">{result.aggregate_change.before_count} reviews</span>
                  </div>
                  <span className="aggregate-arrow">
                    <Icon name="arrow-right" size={22} />
                  </span>
                  <div className="aggregate-side is-after">
                    <span className="aggregate-label">After</span>
                    <strong>{result.aggregate_change.after_avg.toFixed(2)}</strong>
                    <span className="aggregate-count">{result.aggregate_change.after_count} reviews</span>
                  </div>
                  <Pill tone={result.aggregate_change.delta < 0 ? "rose" : result.aggregate_change.delta > 0 ? "green" : "neutral"}>
                    {result.aggregate_change.delta > 0 ? "+" : ""}
                    {result.aggregate_change.delta.toFixed(2)} ★
                  </Pill>
                </div>
                <p className="loop-impact">
                  <Icon name="refresh" size={16} />
                  <span>{result.matching_impact}</span>
                </p>
                <p className="field-hint">
                  Rating component formula: (average − 2.5) ÷ 2.5 × 15 points. A 2.5★ average earns 0
                  points; a 5★ average earns the full 15. New advocates with no reviews get a neutral
                  9 points (60%).
                </p>
              </div>

              <div className="success-actions">
                <Link href={`/lawyers/${result.lawyer.id}`} className="btn btn-primary">
                  <Icon name="user" size={16} /> View updated profile
                </Link>
                <Link href="/match" className="btn btn-outline">
                  <Icon name="sparkles" size={16} /> Run a match with the new score
                </Link>
                <button type="button" className="btn btn-ghost" onClick={resetForm}>
                  <Icon name="plus" size={16} /> Write another review
                </button>
              </div>
            </section>
          ) : (
            <section className="panel review-form-card">
              <h2 className="panel-title">Write a review</h2>
              <p className="panel-sub">
                Choose an advocate, link a completed consultation if you have one, and tell other women
                what the experience was like.
              </p>

              {lawyersError && (
                <div className="alert alert-error" role="alert">
                  <Icon name="alert" size={18} />
                  <div>{lawyersError}</div>
                </div>
              )}

              <div className="form-grid two">
                <label className="field">
                  <span className="field-label">Advocate you are reviewing</span>
                  <select
                    className="select"
                    value={selectedLawyerId}
                    onChange={(event) => pickLawyer(event.target.value)}
                    disabled={lawyersLoading}
                  >
                    <option value="">{lawyersLoading ? "Loading advocates…" : "Select an advocate…"}</option>
                    {pickerLawyers.map((lawyer) => (
                      <option key={lawyer.id} value={lawyer.id}>
                        {lawyer.name} — {lawyer.city} — {lawyer.rating_avg.toFixed(2)}★ ({lawyer.rating_count})
                      </option>
                    ))}
                    {selectedLawyerId && !selectedLawyer && !lawyersLoading && (
                      <option value={selectedLawyerId}>{selectedLawyerId}</option>
                    )}
                  </select>
                  {selectedLawyer && (
                    <span className="field-hint">
                      Current average {selectedLawyer.rating_avg.toFixed(2)}★ from {selectedLawyer.rating_count} reviews ·{" "}
                      <Link href={`/lawyers/${selectedLawyer.id}`} className="text-link">
                        view profile
                      </Link>
                    </span>
                  )}
                </label>

                <label className="field">
                  <span className="field-label">
                    Link a completed booking <em>optional</em>
                  </span>
                  <select
                    className="select"
                    value={selectedBookingId}
                    onChange={(event) => setSelectedBookingId(event.target.value)}
                    disabled={!selectedLawyerId || bookingsLoading || completedBookings.length === 0}
                  >
                    <option value="">
                      {!selectedLawyerId
                        ? "Select an advocate first"
                        : bookingsLoading
                          ? "Loading bookings…"
                          : completedBookings.length === 0
                            ? "No completed bookings — standalone demo review"
                            : "No linked booking — standalone demo review"}
                    </option>
                    {completedBookings.map((booking) => (
                      <option key={booking.id} value={booking.id}>
                        {booking.id} · {formatSlotDate(booking.slot_date)} · {inr(booking.fee)}
                      </option>
                    ))}
                  </select>
                  <span className="field-hint">
                    One review per completed consultation. Standalone reviews are allowed in this mock
                    demo so you can test the loop without a booking.
                  </span>
                </label>
              </div>

              {bookingNotice && bookingNotice.lawyerId === selectedLawyerId && (
                <div className="alert alert-warning" role="status">
                  <Icon name="alert" size={18} />
                  <div>
                    <strong>
                      Booking {bookingNotice.id} is “{titleForStatus(bookingNotice.status)}”{" "}
                      <Pill tone={toneForStatus(bookingNotice.status)}>{titleForStatus(bookingNotice.status)}</Pill>
                    </strong>
                    <p>
                      A booking-linked review unlocks after the consultation is marked completed. Open
                      the lawyer portal to complete it and release escrow, then come back here — or
                      submit a standalone demo review right now.
                    </p>
                    <div className="alert-actions">
                      <Link
                        href={`/portal/lawyer?lawyer=${encodeURIComponent(bookingNotice.lawyerId)}&tab=bookings`}
                        className="btn btn-primary btn-sm"
                      >
                        <Icon name="briefcase" size={15} /> Open lawyer portal to complete
                      </Link>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setBookingNotice(null)}
                      >
                        Continue with a standalone review
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="rating-picker">
                <span className="field-label">Your rating</span>
                <div className="star-picker" role="radiogroup" aria-label="Star rating">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      type="button"
                      key={star}
                      role="radio"
                      aria-checked={rating === star}
                      aria-label={`${star} star${star === 1 ? "" : "s"}`}
                      className={`star-btn${star <= displayRating ? " is-lit" : ""}`}
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      onFocus={() => setHoverRating(star)}
                      onBlur={() => setHoverRating(0)}
                      onClick={() => setRating(star)}
                    >
                      <Icon name="star" size={30} />
                    </button>
                  ))}
                  <span className="star-picker-label">
                    {displayRating > 0 ? ratingLabel(displayRating) : "Tap a star to rate"}
                  </span>
                </div>
              </div>

              <div className="rating-picker">
                <div className="issue-picker-head">
                  <span className="field-label">
                    What stood out? <em>pick up to {MAX_TAGS}</em>
                  </span>
                  {tags.length > 0 && (
                    <button type="button" className="text-btn" onClick={() => setTags([])}>
                      Clear
                    </button>
                  )}
                </div>
                <div className="chip-cloud">
                  {QUICK_TAGS.map((tag) => {
                    const active = tags.includes(tag);
                    return (
                      <button
                        type="button"
                        key={tag}
                        className={`select-chip${active ? " is-selected" : ""}`}
                        aria-pressed={active}
                        disabled={!active && tags.length >= MAX_TAGS}
                        onClick={() => toggleTag(tag)}
                      >
                        {active && <Icon name="check" size={13} />}
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="field">
                <span className="field-label">Your review</span>
                <textarea
                  className="textarea"
                  rows={5}
                  maxLength={1200}
                  value={review}
                  onChange={(event) => setReview(event.target.value)}
                  placeholder="What did the advocate explain well? Did they listen? Were calls or replies on time? What would you tell a friend who is in a similar situation?"
                />
                <span className="field-hint">
                  {review.length}/1200 characters · Do not include case numbers or sensitive details you
                  would not want public.
                </span>
              </label>

              <label className="field">
                <span className="field-label">
                  Display name or initials <em>optional</em>
                </span>
                <input
                  className="input"
                  value={reviewerName}
                  onChange={(event) => setReviewerName(event.target.value)}
                  maxLength={60}
                  placeholder="e.g. Priya S. (defaults to Anonymous)"
                />
              </label>

              {error && (
                <div className="alert alert-error" role="alert">
                  <Icon name="alert" size={18} />
                  <div>{error}</div>
                </div>
              )}

              <div className="form-actions">
                <span className="field-hint">
                  Your review is public on the advocate&apos;s profile and in the recent reviews feed.
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => void handleSubmit()}
                  disabled={submitting}
                >
                  <Icon name="send" size={17} />
                  {submitting ? "Submitting review…" : "Submit review"}
                </button>
              </div>
            </section>
          )}

          <section className="panel">
            <div className="panel-head-row">
              <div>
                <h2 className="panel-title">Recent reviews across the network</h2>
                <p className="panel-sub">Newest first · updates when you submit a review</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRecentTick((tick) => tick + 1)}>
                <Icon name="refresh" size={15} /> Refresh
              </button>
            </div>
            {recentError && <p className="field-hint">{recentError}</p>}
            {recentLoading && recent.length === 0 ? (
              <div className="skeleton skeleton-block" />
            ) : recent.length === 0 ? (
              <p className="muted">No reviews yet.</p>
            ) : (
              <div className="review-list">
                {recent.map((item) => (
                  <article className="review" key={`${item.id}-${item.created_at}`}>
                    <div className="review-head">
                      <Avatar
                        name={item.lawyer_name || item.lawyer_id}
                        seed={`${item.lawyer_id}-${item.id}`}
                        size="sm"
                      />
                      <div className="review-who">
                        <Link href={`/lawyers/${item.lawyer_id}`} className="text-link">
                          {item.lawyer_name || item.lawyer_id}
                        </Link>
                        <span>
                          {item.lawyer_city ? `${item.lawyer_city} · ` : ""}
                          {formatAge(item.created_at)} · {item.reviewer_name || "Anonymous"}
                          {item.booking_id ? " · verified consultation" : ""}
                        </span>
                      </div>
                      <Stars rating={item.rating} size={14} />
                    </div>
                    {item.tags.length > 0 && (
                      <div className="chip-cloud chip-cloud-tight">
                        {item.tags.map((tag) => (
                          <Pill key={tag} tone="outline">
                            {tag}
                          </Pill>
                        ))}
                      </div>
                    )}
                    <p className="review-text">{item.review}</p>
                    <span className="review-date">{formatDate(item.created_at)}</span>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="ratings-side">
          <section className="panel">
            <p className="panel-eyebrow">How reviews move the match</p>
            <h3 className="side-title">Rating is 15% of every match score</h3>
            <div className="formula-box">
              <code>points = (avg − 2.5) ÷ 2.5 × 15</code>
            </div>
            <ul className="mini-facts">
              <li>
                <strong>5.0★</strong>
                <span>15 / 15 points</span>
              </li>
              <li>
                <strong>4.0★</strong>
                <span>9 / 15 points</span>
              </li>
              <li>
                <strong>2.5★ or lower</strong>
                <span>0 / 15 points</span>
              </li>
              <li>
                <strong>New advocate</strong>
                <span>9 / 15 points (neutral)</span>
              </li>
            </ul>
            <p className="field-hint">
              The average and review count on the profile are recomputed from all reviews after every
              submission, so the next match run uses the new number immediately.
            </p>
          </section>

          <section className="panel">
            <p className="panel-eyebrow">Verified feedback loop</p>
            <h3 className="side-title">How to rate a real completed booking</h3>
            <ol className="how-list">
              <li>
                <span>1</span>
                <p>
                  <Link href="/booking" className="text-link">
                    Book a consultation
                  </Link>{" "}
                  and pay by mock UPI (or choose a free legal-aid advocate).
                </p>
              </li>
              <li>
                <span>2</span>
                <p>
                  Open the{" "}
                  <Link href="/portal/lawyer?tab=bookings" className="text-link">
                    lawyer portal
                  </Link>{" "}
                  → Bookings &amp; earnings → “Mark complete &amp; release escrow”.
                </p>
              </li>
              <li>
                <span>3</span>
                <p>Come back here — the completed booking appears in the booking dropdown and unlocks.</p>
              </li>
            </ol>
            <p className="field-hint">
              Each completed booking can be rated once; a second attempt is rejected with a clear
              message.
            </p>
          </section>

          <section className="panel note-panel">
            <Icon name="info" size={18} />
            <p>
              Seeded reviews are generated locally from fictional clients. They exist to show how the
              ratings loop feeds matching — not to describe any real advocate.
            </p>
          </section>
        </aside>
      </div>

      <DisclaimerNote subtle />
    </div>
  );
}
