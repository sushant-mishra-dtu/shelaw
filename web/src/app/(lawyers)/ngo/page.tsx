"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Avatar } from "@/features/lawyers/components/Avatar";
import { BarList, Donut } from "@/features/lawyers/components/Charts";
import { DisclaimerNote, PageHeader } from "@/features/lawyers/components/DisclaimerNote";
import { Icon } from "@/features/lawyers/components/Icons";
import { Modal } from "@/features/lawyers/components/Modal";
import { Pill, toneForStatus, toneForUrgency, titleForStatus } from "@/features/lawyers/components/Pill";
import { Stars } from "@/features/lawyers/components/Stars";
import { getAdminOverview, resetDemo, verifyLawyer } from "@/features/lawyers/lib/api";
import { formatAge, formatDateTime, formatSlotDate, inr } from "@/features/lawyers/lib/format";
import { useAsync, useTaxonomy } from "@/features/lawyers/lib/hooks";
import type { AdminLawyerRow, AdminOverview, LeadStatus, PurposeId } from "@/features/lawyers/lib/types";

const PURPOSE_COLORS: Record<PurposeId, string> = {
  advisory: "#6E4B9E",
  mediation: "#167D7F",
  filing: "#E8A33D",
  defense: "#C2476B",
};

const PURPOSE_FALLBACK: { id: PurposeId; label: string }[] = [
  { id: "advisory", label: "Advisory" },
  { id: "mediation", label: "Mediation" },
  { id: "filing", label: "Filing" },
  { id: "defense", label: "Defense" },
];

const LEAD_STATUS_ORDER: LeadStatus[] = ["new", "contacted", "accepted", "declined", "consulted", "closed"];

interface Banner {
  tone: "success" | "error" | "info";
  text: string;
}

export default function NgoDashboardPage() {
  const { taxonomy } = useTaxonomy();
  const { data, loading, error, reload } = useAsync<AdminOverview>(() => getAdminOverview(), []);

  const [banner, setBanner] = useState<Banner | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [dirSearch, setDirSearch] = useState("");
  const [dirStatus, setDirStatus] = useState<"all" | "verified" | "unverified">("all");
  const [activityTab, setActivityTab] = useState<"leads" | "bookings" | "payments" | "reviews">("leads");

  async function handleRefresh() {
    setRefreshing(true);
    try {
      const fresh = await getAdminOverview();
      reload();
      setBanner({ tone: "info", text: `Dashboard refreshed at ${formatDateTime(new Date().toISOString())} · ${fresh.kpis.leads_total} leads, ${fresh.kpis.bookings_total} bookings.` });
    } catch {
      reload();
    } finally {
      window.setTimeout(() => setRefreshing(false), 300);
    }
  }

  async function handleReset() {
    setResetting(true);
    try {
      const response = await resetDemo();
      setResetOpen(false);
      setBanner({ tone: "success", text: response.message });
      reload();
    } catch (err) {
      setResetOpen(false);
      setBanner({ tone: "error", text: err instanceof Error ? err.message : "Could not reset the demo data." });
    } finally {
      setResetting(false);
    }
  }

  async function handleToggleVerify(row: AdminLawyerRow) {
    setTogglingId(row.id);
    setBanner(null);
    try {
      const response = await verifyLawyer(row.id, !row.verified);
      setBanner({
        tone: response.lawyer.verified ? "success" : "info",
        text: `${response.lawyer.name}: ${response.message}`,
      });
      reload();
    } catch (err) {
      setBanner({ tone: "error", text: err instanceof Error ? err.message : "Could not update verification." });
    } finally {
      setTogglingId(null);
    }
  }

  const purposes = useMemo(() => {
    if (taxonomy?.purposes?.length) return taxonomy.purposes.map((item) => ({ id: item.id, label: item.label }));
    return PURPOSE_FALLBACK;
  }, [taxonomy]);

  const directory = useMemo(() => {
    const rows = data?.lawyers || [];
    const term = dirSearch.trim().toLowerCase();
    return rows.filter((row) => {
      if (dirStatus === "verified" && !row.verified) return false;
      if (dirStatus === "unverified" && row.verified) return false;
      if (!term) return true;
      return [row.name, row.firm, row.city, row.state, row.specialty_labels.join(" ")].join(" ").toLowerCase().includes(term);
    });
  }, [data, dirSearch, dirStatus]);

  // -------------------------------------------------------------- Loading/error
  if (loading && !data) {
    return (
      <div className="container page-pad ngo-page">
        <div className="skeleton skeleton-title" />
        <div className="stat-grid portal-stat-grid">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
            <div className="skeleton skeleton-block" key={index} />
          ))}
        </div>
        <div className="skeleton skeleton-block" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="container page-pad">
        <div className="empty-state">
          <span className="empty-icon">
            <Icon name="alert" size={26} />
          </span>
          <h3>Could not load the NGO dashboard</h3>
          <p>{error}</p>
          <button type="button" className="btn btn-primary" onClick={reload}>
            <Icon name="refresh" size={15} /> Try again
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { kpis } = data;
  const lawyerById = new Map(data.lawyers.map((row) => [row.id, row]));
  const lawyerName = (id: string) => lawyerById.get(id)?.name || id;
  const purposeLabel = (id: string) => purposes.find((item) => item.id === id)?.label || id;
  const verifiedPct = kpis.lawyers_total ? Math.round((kpis.lawyers_verified / kpis.lawyers_total) * 100) : 0;

  const purposeItems = purposes.map((purpose) => ({
    label: purpose.label,
    value: data.leads_by_purpose[purpose.id as PurposeId] || 0,
    color: PURPOSE_COLORS[purpose.id as PurposeId] || "#6E4B9E",
  }));
  const purposeTotal = purposeItems.reduce((sum, item) => sum + item.value, 0);

  const leadStatusItems = LEAD_STATUS_ORDER.map((status) => ({
    label: titleForStatus(status),
    value: data.leads_by_status[status] || 0,
  }));

  const bookingStatusItems = ["pending_payment", "confirmed", "completed", "cancelled"].map((status) => ({
    label: titleForStatus(status),
    value: (data.bookings_by_status as unknown as Record<string, number>)[status] || 0,
  }));

  const urgencyItems = [
    { label: "High urgency", value: data.leads_by_urgency.high || 0 },
    { label: "Medium urgency", value: data.leads_by_urgency.medium || 0 },
    { label: "Low urgency", value: data.leads_by_urgency.low || 0 },
  ];

  const specialtyItems = data.lawyers_by_specialty.slice(0, 8).map((item) => ({
    label: item.label,
    value: item.count,
    hint: item.full_label,
  }));
  const cityItems = data.lawyers_by_city.slice(0, 8).map((item) => ({ label: item.city, value: item.count }));

  const sizeMix = [
    { label: "Free legal aid", value: kpis.free_legal_aid_lawyers, color: "#2F9E6E" },
    { label: "Pro bono (paid tier)", value: Math.max(0, kpis.pro_bono_lawyers - kpis.free_legal_aid_lawyers), color: "#167D7F" },
    { label: "Private paid", value: Math.max(0, kpis.lawyers_total - kpis.pro_bono_lawyers), color: "#6E4B9E" },
  ];

  return (
    <div className="container page-pad ngo-page">
      <PageHeader
        eyebrow="NGO dashboard · Features 26–27 visibility"
        title="Network, referrals & mock escrow at a glance"
        lead="A partner view of the whole Lawyer Matching slice: who is available, what women are asking for, where the gaps are, how much sits in mock escrow, and which advocates are verified. You can verify or unverify an advocate on the spot. This is a demo with made-up data, so there is no sign-in."
        actions={
          <>
            <button type="button" className="btn btn-outline" onClick={() => void handleRefresh()} disabled={refreshing}>
              <Icon name="refresh" size={16} /> {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setResetOpen(true)}>
              <Icon name="trash" size={16} /> Reset demo data
            </button>
          </>
        }
      />

      {banner && (
        <div className={`alert alert-${banner.tone} portal-banner`} role={banner.tone === "error" ? "alert" : "status"}>
          <Icon name={banner.tone === "error" ? "alert" : banner.tone === "success" ? "check" : "info"} size={18} />
          <div>{banner.text}</div>
          <button type="button" className="icon-btn alert-close" onClick={() => setBanner(null)} aria-label="Dismiss message">
            <Icon name="x" size={16} />
          </button>
        </div>
      )}

      {/* --------------------------------- KPIs --------------------------------- */}
      <div className="stat-grid portal-stat-grid">
        <div className="stat-card stat-green">
          <span className="stat-card-icon">
            <Icon name="verified" size={19} />
          </span>
          <span className="stat-card-label">Verified advocates</span>
          <strong className="stat-card-value">
            {kpis.lawyers_verified}
            <small> / {kpis.lawyers_total}</small>
          </strong>
          <span className="stat-card-sub">
            {verifiedPct}% verified · {kpis.lawyers_unverified} hidden from matching
          </span>
        </div>
        <div className="stat-card stat-plum">
          <span className="stat-card-icon">
            <Icon name="mail" size={19} />
          </span>
          <span className="stat-card-label">Client leads</span>
          <strong className="stat-card-value">{kpis.leads_total}</strong>
          <span className="stat-card-sub">
            {kpis.leads_new} new · {kpis.leads_high_urgency} high urgency
          </span>
        </div>
        <div className="stat-card stat-teal">
          <span className="stat-card-icon">
            <Icon name="calendar" size={19} />
          </span>
          <span className="stat-card-label">Bookings</span>
          <strong className="stat-card-value">{kpis.bookings_total}</strong>
          <span className="stat-card-sub">
            {kpis.bookings_confirmed} confirmed · {kpis.bookings_completed} completed
          </span>
        </div>
        <div className="stat-card stat-marigold">
          <span className="stat-card-icon">
            <Icon name="rupee" size={19} />
          </span>
          <span className="stat-card-label">Mock GMV (held + released)</span>
          <strong className="stat-card-value">{inr(kpis.gmv_confirmed)}</strong>
          <span className="stat-card-sub">{inr(kpis.refunded_total)} refunded (mock) on cancellation</span>
        </div>
        <div className="stat-card stat-marigold">
          <span className="stat-card-icon">
            <Icon name="lock" size={19} />
          </span>
          <span className="stat-card-label">Held in mock escrow</span>
          <strong className="stat-card-value">{inr(kpis.escrow_held_gross)}</strong>
          <span className="stat-card-sub">{inr(kpis.platform_commission_in_escrow)} commission included, not yet earned</span>
        </div>
        <div className="stat-card stat-green">
          <span className="stat-card-icon">
            <Icon name="wallet" size={19} />
          </span>
          <span className="stat-card-label">Released to advocates</span>
          <strong className="stat-card-value">{inr(kpis.released_to_lawyers)}</strong>
          <span className="stat-card-sub">{inr(kpis.platform_commission_earned)} platform commission earned</span>
        </div>
        <div className="stat-card stat-rose">
          <span className="stat-card-icon">
            <Icon name="star" size={19} />
          </span>
          <span className="stat-card-label">Average client rating</span>
          <strong className="stat-card-value">{kpis.avg_rating.toFixed(2)} ★</strong>
          <span className="stat-card-sub">{kpis.ratings_total.toLocaleString("en-IN")} seeded reviews feeding matching</span>
        </div>
        <div className="stat-card stat-plum">
          <span className="stat-card-icon">
            <Icon name="pin" size={19} />
          </span>
          <span className="stat-card-label">Coverage</span>
          <strong className="stat-card-value">
            {kpis.cities_covered}
            <small> cities</small>
          </strong>
          <span className="stat-card-sub">
            {kpis.languages_covered} languages · {kpis.pro_bono_lawyers} pro bono · {kpis.free_legal_aid_lawyers} free legal aid
          </span>
        </div>
      </div>

      <div className="alert alert-info">
        <Icon name="sparkles" size={18} />
        <div>
          <strong>Empty panels are expected after a reset.</strong> Seeded data starts with advocates and
          reviews only. Create a lead from the{" "}
          <Link href="/match" className="text-link">
            matcher
          </Link>{" "}
          or run the{" "}
          <Link href="/lawyers/test" className="text-link">
            test page
          </Link>{" "}
          and watch leads, bookings, escrow and commission appear here.
        </div>
      </div>

      {/* -------------------------------- Charts -------------------------------- */}
      <div className="ngo-chart-grid">
        <section className="panel">
          <div className="panel-head-row">
            <div>
              <p className="panel-eyebrow">Demand mix</p>
              <h2 className="panel-title">Leads by purpose</h2>
            </div>
            <Pill tone="outline">{purposeTotal} total</Pill>
          </div>
          <Donut
            items={purposeItems}
            centerLabel={String(purposeTotal)}
            centerSub={purposeTotal === 1 ? "lead" : "leads"}
          />
          <p className="field-hint">
            Purpose is classified from the client&apos;s story (Feature 20) and used as a strong filter
            in matching.
          </p>
        </section>

        <section className="panel">
          <p className="panel-eyebrow">Referral pipeline</p>
          <h2 className="panel-title">Leads by status</h2>
          <BarList items={leadStatusItems} color="plum" emptyText="No leads yet — share an intake to see the pipeline." />
          <p className="panel-eyebrow ngo-subhead">Urgency mix</p>
          <BarList items={urgencyItems} color="rose" emptyText="No urgency data yet." />
        </section>

        <section className="panel">
          <p className="panel-eyebrow">Consultations & money</p>
          <h2 className="panel-title">Bookings by status</h2>
          <BarList items={bookingStatusItems} color="teal" emptyText="No bookings yet — try the booking flow." />
          <p className="panel-eyebrow ngo-subhead">Escrow ledger (mock)</p>
          <ul className="ledger-list">
            <li>
              <span>Held in escrow</span>
              <strong>{inr(kpis.escrow_held_gross)}</strong>
            </li>
            <li>
              <span>Platform commission in escrow</span>
              <strong>{inr(kpis.platform_commission_in_escrow)}</strong>
            </li>
            <li>
              <span>Released to advocates</span>
              <strong>{inr(kpis.released_to_lawyers)}</strong>
            </li>
            <li>
              <span>Platform commission earned</span>
              <strong>{inr(kpis.platform_commission_earned)}</strong>
            </li>
            <li>
              <span>Refunded on cancellation</span>
              <strong>{inr(kpis.refunded_total)}</strong>
            </li>
          </ul>
          <p className="field-hint">Commission: 0% free · 12% up to ₹1,000 · 15% above ₹1,000. All money is mock.</p>
        </section>

        <section className="panel">
          <div className="panel-head-row">
            <div>
              <p className="panel-eyebrow">Supply</p>
              <h2 className="panel-title">Advocate network</h2>
            </div>
          </div>
          <div className="ngo-two-charts">
            <div>
              <p className="panel-eyebrow ngo-subhead">By fee & access</p>
              <Donut
                items={sizeMix}
                centerLabel={String(kpis.lawyers_total)}
                centerSub="advocates"
              />
            </div>
          </div>
        </section>
      </div>

      <div className="ngo-chart-grid ngo-chart-grid-2">
        <section className="panel">
          <p className="panel-eyebrow">Where expertise sits</p>
          <h2 className="panel-title">Advocates by specialty</h2>
          <BarList items={specialtyItems} color="teal" showPercent={false} emptyText="No specialty data." />
          <p className="field-hint">Top 8 of {data.lawyers_by_specialty.length} specialties; each advocate can list several.</p>
        </section>
        <section className="panel">
          <p className="panel-eyebrow">Where advocates sit</p>
          <h2 className="panel-title">Advocates by city</h2>
          <BarList items={cityItems} color="marigold" showPercent={false} emptyText="No city data." />
          <p className="field-hint">
            Coverage gap insight: when a city has few advocates for a purpose, matching widens to the
            state and labels every widened result.
          </p>
        </section>
      </div>

      {/* ------------------------------ Top lawyers ------------------------------ */}
      <section className="panel">
        <div className="panel-head-row">
          <div>
            <p className="panel-eyebrow">Quality</p>
            <h2 className="panel-title">Highest rated advocates right now</h2>
          </div>
          <Pill tone="outline">Rating = 15% of match score</Pill>
        </div>
        <div className="top-lawyer-grid">
          {data.top_lawyers.map((lawyer, index) => (
            <Link href={`/lawyers/${lawyer.id}`} className="top-lawyer" key={lawyer.id}>
              <span className="top-lawyer-rank">{index + 1}</span>
              <Avatar name={lawyer.name} seed={lawyer.id} size="sm" />
              <span className="top-lawyer-info">
                <strong>{lawyer.name}</strong>
                <em>
                  {lawyer.city} · {lawyer.specialty_labels.slice(0, 2).join(", ")}
                </em>
              </span>
              <Stars rating={lawyer.rating_avg} count={lawyer.rating_count} size={13} showValue />
            </Link>
          ))}
        </div>
      </section>

      {/* ---------------------------- Recent activity ---------------------------- */}
      <section className="panel">
        <div className="panel-head-row">
          <div>
            <p className="panel-eyebrow">Live activity</p>
            <h2 className="panel-title">Recent leads, bookings, payments &amp; reviews</h2>
          </div>
          <div className="tab-chips" role="tablist" aria-label="Recent activity type">
            {(
              [
                { id: "leads", label: `Leads (${data.recent_leads.length})` },
                { id: "bookings", label: `Bookings (${data.recent_bookings.length})` },
                { id: "payments", label: `Payments (${data.recent_payments.length})` },
                { id: "reviews", label: `Reviews (${data.recent_ratings.length})` },
              ] as const
            ).map((item) => (
              <button
                type="button"
                key={item.id}
                role="tab"
                aria-selected={activityTab === item.id}
                className={`chip-btn${activityTab === item.id ? " is-selected" : ""}`}
                onClick={() => setActivityTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {activityTab === "leads" && (
          <div className="table-wrap">
            {data.recent_leads.length === 0 ? (
              <div className="mini-empty">
                <Icon name="mail" size={22} />
                <p>No leads yet. Share a structured intake from the matcher or the test page and it will show up here.</p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Lead</th>
                    <th>Client</th>
                    <th>Purpose</th>
                    <th>Issues</th>
                    <th>Advocate</th>
                    <th>Urgency</th>
                    <th>Status</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent_leads.map((lead) => (
                    <tr key={lead.id}>
                      <td className="mono">{lead.id}</td>
                      <td>
                        <strong>{lead.client_name || "Anonymous"}</strong>
                        {lead.city ? <span className="cell-sub">{lead.city}</span> : null}
                      </td>
                      <td>{purposeLabel(lead.purpose)}</td>
                      <td className="cell-tags">
                        {lead.issue_labels.slice(0, 2).map((label) => (
                          <Pill key={label} tone="outline">
                            {label}
                          </Pill>
                        ))}
                        {lead.issue_labels.length === 0 && <span className="muted small">General</span>}
                        {lead.issue_labels.length > 2 && <span className="muted small">+{lead.issue_labels.length - 2}</span>}
                      </td>
                      <td>{lead.lawyer_name || lawyerName(lead.lawyer_id)}</td>
                      <td>
                        <Pill tone={toneForUrgency(lead.urgency)}>{lead.urgency}</Pill>
                      </td>
                      <td>
                        <Pill tone={toneForStatus(lead.status)}>{titleForStatus(lead.status)}</Pill>
                      </td>
                      <td>{formatAge(lead.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activityTab === "bookings" && (
          <div className="table-wrap">
            {data.recent_bookings.length === 0 ? (
              <div className="mini-empty">
                <Icon name="calendar" size={22} />
                <p>No bookings yet. Book a consultation with mock UPI escrow and it will appear here.</p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Booking</th>
                    <th>Advocate</th>
                    <th>Slot</th>
                    <th>Fee</th>
                    <th>Commission</th>
                    <th>Payout</th>
                    <th>Status</th>
                    <th>Payment</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent_bookings.map((booking) => (
                    <tr key={booking.id}>
                      <td className="mono">{booking.id}</td>
                      <td>
                        <strong>{lawyerName(booking.lawyer_id)}</strong>
                        <span className="cell-sub">
                          {booking.mode_label} · {booking.purpose_label}
                        </span>
                      </td>
                      <td>
                        {formatSlotDate(booking.slot_date)}
                        <span className="cell-sub">{booking.slot_time}</span>
                      </td>
                      <td>{inr(booking.fee)}</td>
                      <td>
                        {inr(booking.commission_amount)}
                        <span className="cell-sub">{booking.commission_percent}%</span>
                      </td>
                      <td>{inr(booking.lawyer_payout)}</td>
                      <td>
                        <Pill tone={toneForStatus(booking.status)}>{titleForStatus(booking.status)}</Pill>
                      </td>
                      <td>
                        <Pill tone={toneForStatus(booking.payment_status)}>{titleForStatus(booking.payment_status)}</Pill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activityTab === "payments" && (
          <div className="table-wrap">
            {data.recent_payments.length === 0 ? (
              <div className="mini-empty">
                <Icon name="wallet" size={22} />
                <p>No mock UPI attempts yet. Failed attempts, escrow holds, releases and refunds will all be listed here.</p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Payment</th>
                    <th>Booking</th>
                    <th>UPI ID (mock)</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Transaction ref</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent_payments.map((payment) => (
                    <tr key={payment.id}>
                      <td className="mono">{payment.id}</td>
                      <td className="mono">{payment.booking_id}</td>
                      <td>{payment.upi_id}</td>
                      <td>{inr(payment.amount)}</td>
                      <td>
                        <Pill
                          tone={
                            payment.status === "success" || payment.status === "released"
                              ? "green"
                              : payment.status === "failed"
                                ? "rose"
                                : payment.status === "refunded"
                                  ? "neutral"
                                  : "marigold"
                          }
                        >
                          {payment.status === "success" ? "In escrow" : titleForStatus(payment.status)}
                        </Pill>
                      </td>
                      <td className="mono">{payment.txn_ref || "—"}</td>
                      <td>{formatDateTime(payment.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activityTab === "reviews" && (
          <div className="mini-review-grid">
            {data.recent_ratings.length === 0 ? (
              <div className="mini-empty">
                <Icon name="star" size={22} />
                <p>No reviews yet.</p>
              </div>
            ) : (
              data.recent_ratings.map((item) => (
                <article className="mini-review" key={`${item.id}-${item.created_at}`}>
                  <div className="mini-review-head">
                    <strong>{item.reviewer_name || "Anonymous"}</strong>
                    <Stars rating={item.rating} size={13} />
                  </div>
                  <Link href={`/lawyers/${item.lawyer_id}`} className="text-link small">
                    {item.lawyer_name || lawyerName(item.lawyer_id)} · {formatAge(item.created_at)}
                  </Link>
                  <p>{item.review}</p>
                </article>
              ))
            )}
          </div>
        )}
      </section>

      {/* ---------------------------- Lawyer directory ---------------------------- */}
      <section className="panel ngo-directory">
        <div className="panel-head-row">
          <div>
            <p className="panel-eyebrow">Verification queue</p>
            <h2 className="panel-title">Advocate directory &amp; verification</h2>
            <p className="panel-sub">
              Unverified advocates stay in the database but are hidden from the public directory, the
              matcher and the booking picker. Toggling here is the mock equivalent of a Bar Council
              credential check.
            </p>
          </div>
          <Pill tone={kpis.lawyers_unverified > 0 ? "rose" : "green"}>
            {kpis.lawyers_unverified > 0 ? `${kpis.lawyers_unverified} unverified — hidden` : "All advocates verified"}
          </Pill>
        </div>

        <div className="directory-toolbar">
          <span className="search-box">
            <Icon name="search" size={17} />
            <input
              className="search-input"
              value={dirSearch}
              onChange={(event) => setDirSearch(event.target.value)}
              placeholder="Search name, firm, city or specialty…"
              aria-label="Search directory"
            />
          </span>
          <div className="tab-chips" role="group" aria-label="Filter by verification">
            {(
              [
                { id: "all", label: `All (${data.lawyers.length})` },
                { id: "verified", label: `Verified (${kpis.lawyers_verified})` },
                { id: "unverified", label: `Unverified (${kpis.lawyers_unverified})` },
              ] as const
            ).map((item) => (
              <button
                type="button"
                key={item.id}
                className={`chip-btn${dirStatus === item.id ? " is-selected" : ""}`}
                onClick={() => setDirStatus(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="table-wrap">
          {directory.length === 0 ? (
            <div className="mini-empty">
              <Icon name="search" size={22} />
              <p>No advocate matches these filters.</p>
            </div>
          ) : (
            <table className="data-table directory-table">
              <thead>
                <tr>
                  <th>Advocate</th>
                  <th>City</th>
                  <th>Specialties</th>
                  <th>Fee</th>
                  <th>Rating</th>
                  <th>Leads</th>
                  <th>Bookings</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {directory.map((row) => {
                  const busy = togglingId === row.id;
                  return (
                    <tr key={row.id} className={row.verified ? "" : "row-unverified"}>
                      <td>
                        <div className="table-person">
                          <Avatar name={row.name} seed={row.id} size="xs" />
                          <div>
                            <Link href={`/lawyers/${row.id}`} className="text-link">
                              {row.name}
                            </Link>
                            <span className="cell-sub">{row.firm}</span>
                          </div>
                        </div>
                      </td>
                      <td>{row.city}</td>
                      <td className="cell-tags">
                        {row.specialty_labels.slice(0, 2).map((label) => (
                          <Pill key={label} tone="outline">
                            {label}
                          </Pill>
                        ))}
                        {row.specialty_labels.length > 2 && <span className="muted small">+{row.specialty_labels.length - 2}</span>}
                      </td>
                      <td>
                        {row.consultation_fee === 0 ? (
                          <strong className="fee-free">Free legal aid</strong>
                        ) : (
                          <>
                            {inr(row.consultation_fee)}
                            {row.accepts_pro_bono && <span className="cell-sub">Pro bono accepted</span>}
                          </>
                        )}
                      </td>
                      <td>
                        <Stars rating={row.rating_avg} count={row.rating_count} size={12} showValue />
                      </td>
                      <td>{row.leads_count}</td>
                      <td>{row.bookings_count}</td>
                      <td>
                        <Pill tone={row.verified ? "green" : "rose"} icon={<Icon name={row.verified ? "verified" : "alert"} size={12} />}>
                          {row.verified ? "Verified" : "Unverified"}
                        </Pill>
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`btn btn-sm ${row.verified ? "btn-outline danger-text" : "btn-primary"}`}
                          disabled={busy}
                          onClick={() => void handleToggleVerify(row)}
                        >
                          {busy ? "Saving…" : row.verified ? "Unverify" : "Verify (mock)"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <p className="field-hint">
          Showing {directory.length} of {data.lawyers.length} advocates. Try unverifying one, then search
          for them in the{" "}
          <Link href="/lawyers" className="text-link">
            public directory
          </Link>{" "}
          — they disappear until re-verified. Remember to re-verify, or use “Reset demo data”.
        </p>
      </section>

      <div className="data-note">
        <Icon name="info" size={18} />
        <p>
          <strong>NGO demo notice:</strong> all advocates, reviews, leads, payments and escrow entries
          are fictional and kept only while the demo server runs. No real UPI payment is initiated
          and no real money moves.
        </p>
      </div>
      <DisclaimerNote subtle />

      <Modal
        open={resetOpen}
        onClose={() => {
          if (!resetting) setResetOpen(false);
        }}
        title="Reset the demo database?"
        subtitle="This restores the seeded starting point for Features 20–27."
        size="md"
      >
        <p className="modal-text">
          This will restore all {kpis.lawyers_total} fictional advocates to their seeded profiles and
          verification status, re-seed the {kpis.ratings_total.toLocaleString("en-IN")} generated reviews,
          and <strong>permanently clear</strong> every lead, booking, payment and review created during
          the demo.
        </p>
        <p className="field-hint">Use this after running the test page or a demo walkthrough.</p>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setResetOpen(false)} disabled={resetting}>
            Keep my data
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void handleReset()} disabled={resetting}>
            <Icon name="trash" size={16} /> {resetting ? "Resetting…" : "Reset demo data"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
