"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { DisclaimerNote, PageHeader } from "@/components/DisclaimerNote";
import { Icon, PurposeIcon, type IconName } from "@/components/Icons";
import { Pill, toneForStatus, toneForUrgency, titleForStatus } from "@/components/Pill";
import { Stars } from "@/components/Stars";
import {
  cancelBooking,
  completeBooking,
  getPortalOverview,
  listLawyers,
  updateLawyer,
  updateLead,
} from "@/lib/api";
import { formatAge, formatDate, formatDateTime, formatSlotDate, inr, pluralize } from "@/lib/format";
import { errorMessage, useTaxonomy } from "@/lib/hooks";
import { PORTAL_LAWYER_KEY, readLS, removeLS, writeLS } from "@/lib/storage";
import type {
  Booking,
  Lead,
  LeadStatus,
  Lawyer,
  ModeId,
  PortalOverview,
  PurposeId,
} from "@/lib/types";

type TabId = "overview" | "leads" | "bookings" | "profile" | "reviews";

const TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: "overview", label: "Overview", icon: "compass" },
  { id: "leads", label: "Lead inbox", icon: "mail" },
  { id: "bookings", label: "Bookings & earnings", icon: "wallet" },
  { id: "profile", label: "Profile editor", icon: "user" },
  { id: "reviews", label: "Reviews", icon: "star" },
];

const QUICK_PICKS = [
  { id: "priya-nair", note: "Kochi · cyber & property · ₹450" },
  { id: "kavya-reddy", note: "Hyderabad · POSH at work · ₹1,200" },
  { id: "ananya-sharma", note: "Delhi · legal aid · domestic violence" },
  { id: "zoya-sheikh", note: "Mumbai · free legal aid · phone only" },
];

const LEAD_ACTIONS: { status: LeadStatus; label: string; variant: string }[] = [
  { status: "contacted", label: "Mark contacted", variant: "btn-outline btn-sm" },
  { status: "accepted", label: "Accept lead", variant: "btn-primary btn-sm" },
  { status: "declined", label: "Decline", variant: "btn-ghost btn-sm danger-text" },
  { status: "consulted", label: "Mark consulted", variant: "btn-outline btn-sm" },
  { status: "closed", label: "Close lead", variant: "btn-ghost btn-sm" },
];

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LEAD_STATUSES: LeadStatus[] = ["new", "contacted", "accepted", "declined", "consulted", "closed"];

interface ProfileForm {
  bio: string;
  city: string;
  consultation_fee: string;
  accepts_pro_bono: boolean;
  services: PurposeId[];
  languages: string[];
  specialties: string[];
  consultation_modes: ModeId[];
  working_days: string[];
  slots: string;
  response_time_hours: string;
}

function formFromLawyer(lawyer: Lawyer): ProfileForm {
  return {
    bio: lawyer.bio,
    city: lawyer.city,
    consultation_fee: String(lawyer.consultation_fee),
    accepts_pro_bono: lawyer.accepts_pro_bono,
    services: [...lawyer.services],
    languages: [...lawyer.languages],
    specialties: [...lawyer.specialties],
    consultation_modes: [...lawyer.consultation_modes],
    working_days: [...lawyer.working_days],
    slots: lawyer.slots.join(", "),
    response_time_hours: String(lawyer.response_time_hours),
  };
}

function toggleValue<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function daysInOrder(days: string[]): string[] {
  return DAYS.filter((day) => days.includes(day));
}

interface Banner {
  tone: "success" | "error" | "info" | "warning";
  text: string;
}

export function PortalClient() {
  const searchParams = useSearchParams();
  const { taxonomy } = useTaxonomy();

  const [initial] = useState(() => {
    const params = new URLSearchParams(searchParams ? searchParams.toString() : "");
    const tabParam = params.get("tab") || "";
    const tabOk = TABS.some((item) => item.id === tabParam);
    return {
      lawyerId: (params.get("lawyer") || "").trim(),
      tab: (tabOk ? tabParam : "overview") as TabId,
    };
  });

  const [hydrated, setHydrated] = useState(false);
  const [lawyerId, setLawyerId] = useState(initial.lawyerId);
  const [tab, setTab] = useState<TabId>(initial.tab);
  const pendingTabRef = useRef<TabId | null>(null);

  const [overview, setOverview] = useState<PortalOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);

  const [busyLeadId, setBusyLeadId] = useState<string | null>(null);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [leadFilter, setLeadFilter] = useState<"all" | LeadStatus>("all");

  const [profileForm, setProfileForm] = useState<ProfileForm | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [pickerLawyers, setPickerLawyers] = useState<Lawyer[]>([]);
  const [pickerLoading, setPickerLoading] = useState(true);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [pickerSearch, setPickerSearch] = useState("");

  // Read the saved demo session once on the client, and keep a roster for the picker/switcher.
  useEffect(() => {
    if (!initial.lawyerId) {
      const stored = readLS<string>(PORTAL_LAWYER_KEY, "");
      if (stored) setLawyerId(stored);
    } else {
      writeLS(PORTAL_LAWYER_KEY, initial.lawyerId);
    }
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let alive = true;
    listLawyers({ limit: 100 })
      .then((res) => {
        if (alive) {
          setPickerLawyers(res.items);
          setPickerError(null);
        }
      })
      .catch((err) => {
        if (alive) setPickerError(errorMessage(err));
      })
      .finally(() => {
        if (alive) setPickerLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const loadOverview = useCallback(async (id: string, mode: "full" | "silent" = "full") => {
    if (mode === "full") {
      setLoading(true);
      setOverview(null);
    }
    setError(null);
    try {
      const data = await getPortalOverview(id);
      setOverview(data);
      setProfileForm(formFromLawyer(data.lawyer));
      setProfileError(null);
    } catch (err) {
      setError(errorMessage(err));
      if (mode === "full") setOverview(null);
    } finally {
      if (mode === "full") setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!hydrated || !lawyerId) return;
    setTab(pendingTabRef.current ?? initial.tab);
    pendingTabRef.current = null;
    setLeadFilter("all");
    setBanner(null);
    void loadOverview(lawyerId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, lawyerId]);

  function signIn(id: string, nextTab: TabId = "overview") {
    if (!id) return;
    writeLS(PORTAL_LAWYER_KEY, id);
    setBanner(null);
    setLeadFilter("all");
    pendingTabRef.current = nextTab;
    if (id === lawyerId) {
      setTab(nextTab);
      void loadOverview(id);
    } else {
      setLawyerId(id);
    }
  }

  function signOut() {
    removeLS(PORTAL_LAWYER_KEY);
    setLawyerId("");
    setOverview(null);
    setError(null);
    setBanner(null);
    setProfileForm(null);
    setTab("overview");
  }

  async function handleLeadStatus(lead: Lead, status: LeadStatus) {
    setBusyLeadId(lead.id);
    setBanner(null);
    try {
      const response = await updateLead(lead.id, status);
      setBanner({
        tone: "success",
        text: `${response.lead.id} · ${response.message} ${lead.client_name ? `(${lead.client_name})` : ""}`.trim(),
      });
      if (lawyerId) await loadOverview(lawyerId, "silent");
    } catch (err) {
      setBanner({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusyLeadId(null);
    }
  }

  async function handleComplete(booking: Booking) {
    setBusyBookingId(booking.id);
    setBanner(null);
    try {
      const response = await completeBooking(booking.id);
      const release = response.escrow_release;
      setBanner({
        tone: "success",
        text: release
          ? `${response.message} Escrow ledger: ${inr(release.gross_fee)} held → ${inr(release.advocate_payout)} to you + ${inr(release.platform_commission)} platform commission (${release.commission_percent}%).`
          : response.message,
      });
      if (lawyerId) await loadOverview(lawyerId, "silent");
    } catch (err) {
      setBanner({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusyBookingId(null);
    }
  }

  async function handleCancel(booking: Booking) {
    setBusyBookingId(booking.id);
    setBanner(null);
    try {
      const response = await cancelBooking(booking.id);
      setBanner({ tone: "info", text: response.message });
      if (lawyerId) await loadOverview(lawyerId, "silent");
    } catch (err) {
      setBanner({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusyBookingId(null);
    }
  }

  async function handleSaveProfile() {
    if (!overview || !profileForm) return;
    setProfileError(null);
    setBanner(null);
    const problems: string[] = [];
    const feeNum = Number(profileForm.consultation_fee);
    const hoursNum = Number(profileForm.response_time_hours);
    const slots = profileForm.slots
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (profileForm.bio.trim().length < 20) problems.push("Bio should be at least 20 characters.");
    if (profileForm.bio.trim().length > 1200) problems.push("Bio should be under 1,200 characters.");
    if (!Number.isFinite(feeNum) || feeNum < 0 || feeNum > 100000 || !Number.isInteger(feeNum)) {
      problems.push("Consultation fee must be a whole number between ₹0 and ₹1,00,000.");
    }
    if (!Number.isFinite(hoursNum) || hoursNum < 0.5 || hoursNum > 168) {
      problems.push("Response time must be between 0.5 and 168 hours.");
    }
    if (profileForm.services.length === 0) problems.push("Keep at least one purpose of help switched on.");
    if (profileForm.languages.length === 0) problems.push("Keep at least one language.");
    if (profileForm.specialties.length === 0) problems.push("Keep at least one specialty.");
    if (profileForm.consultation_modes.length === 0) problems.push("Keep at least one consultation mode.");
    if (profileForm.working_days.length === 0) problems.push("Keep at least one working day.");
    if (slots.length === 0) problems.push("Add at least one time slot (comma separated).");
    if (slots.length > 10) problems.push("Keep at most 10 time slots.");
    if (problems.length > 0) {
      setProfileError(problems.join(" "));
      return;
    }
    setSavingProfile(true);
    try {
      const response = await updateLawyer(overview.lawyer.id, {
        bio: profileForm.bio.trim(),
        city: profileForm.city,
        consultation_fee: feeNum,
        accepts_pro_bono: profileForm.accepts_pro_bono,
        services: profileForm.services,
        languages: profileForm.languages,
        specialties: profileForm.specialties,
        consultation_modes: profileForm.consultation_modes,
        working_days: daysInOrder(profileForm.working_days),
        slots,
        response_time_hours: hoursNum,
      });
      setBanner({ tone: "success", text: response.message });
      await loadOverview(overview.lawyer.id, "silent");
      setProfileForm(formFromLawyer(response.lawyer));
    } catch (err) {
      setProfileError(errorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  }

  const pickerResults = useMemo(() => {
    const term = pickerSearch.trim().toLowerCase();
    if (!term) return pickerLawyers;
    return pickerLawyers.filter((lawyer) =>
      [lawyer.name, lawyer.firm, lawyer.city, lawyer.state, lawyer.specialty_labels.join(" "), lawyer.language_names.join(" ")]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [pickerLawyers, pickerSearch]);

  const dirty = useMemo(() => {
    if (!overview || !profileForm) return false;
    return JSON.stringify(profileForm) !== JSON.stringify(formFromLawyer(overview.lawyer));
  }, [overview, profileForm]);

  const filteredLeads = useMemo(() => {
    if (!overview) return [];
    return leadFilter === "all" ? overview.leads : overview.leads.filter((lead) => lead.status === leadFilter);
  }, [overview, leadFilter]);

  const purposeLabel = (id: string) =>
    taxonomy?.purposes.find((item) => item.id === id)?.short || id.charAt(0).toUpperCase() + id.slice(1);

  // -------------------------------------------------------------------------
  // Sign-in gate
  // -------------------------------------------------------------------------
  if (!hydrated) {
    return (
      <div className="container page-pad">
        <div className="skeleton skeleton-title" />
        <div className="skeleton skeleton-block" />
      </div>
    );
  }

  if (!lawyerId) {
    const quickLawyers = QUICK_PICKS.map((pick) => ({
      ...pick,
      lawyer: pickerLawyers.find((lawyer) => lawyer.id === pick.id) || null,
    }));
    return (
      <div className="container page-pad portal-page">
        <PageHeader
          eyebrow="Feature 26 · Lawyer portal"
          title="Your practice, in one calm workspace"
          lead="This is a demo portal for the fictional advocates in the SheLaw network. Sign in as any advocate to see prioritised leads, bookings and mock escrow earnings, edit your public profile live, and read every review."
          actions={
            <Pill tone="plum" icon={<Icon name="lock" size={13} />}>
              Mock sign-in · no password needed
            </Pill>
          }
        />

        <div className="signin-grid">
          <section className="panel signin-quick">
            <p className="panel-eyebrow">Quick demo sign-in</p>
            <h2 className="panel-title">Pick an advocate to explore</h2>
            <p className="panel-sub">
              These four cover the main demo stories: low-fee private, high-fee POSH, free legal aid
              with an intake lead, and a phone-only legal-aid advocate.
            </p>
            <div className="quick-pick-grid">
              {quickLawyers.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className="quick-pick"
                  onClick={() => signIn(item.id)}
                >
                  <Avatar name={item.lawyer?.name || item.id} seed={item.id} size="md" />
                  <span className="quick-pick-info">
                    <strong>{item.lawyer?.name || item.id}</strong>
                    <em>{item.note}</em>
                    <span className="quick-pick-meta">
                      {item.lawyer ? (
                        <>
                          <Stars rating={item.lawyer.rating_avg} size={12} /> {item.lawyer.rating_avg.toFixed(2)}
                          {item.lawyer.consultation_fee === 0 ? " · Free legal aid" : ` · ${inr(item.lawyer.consultation_fee)}`}
                        </>
                      ) : (
                        "Loading profile…"
                      )}
                    </span>
                  </span>
                  <span className="quick-pick-go">
                    <Icon name="arrow-right" size={17} />
                  </span>
                </button>
              ))}
            </div>
            <div className="signin-note">
              <Icon name="info" size={16} />
              <p>
                Signing in only stores the advocate&apos;s id in this browser (localStorage) so the
                portal can reload on the same demo account. There is no real authentication, and
                nothing here is a real advocate or real client data.
              </p>
            </div>
          </section>

          <section className="panel signin-roster">
            <div className="panel-head-row">
              <div>
                <p className="panel-eyebrow">Full roster</p>
                <h2 className="panel-title">Or choose any of the {pickerLawyers.length || 37} advocates</h2>
              </div>
            </div>
            <div className="search-box signin-search">
              <Icon name="search" size={17} />
              <input
                className="search-input"
                value={pickerSearch}
                onChange={(event) => setPickerSearch(event.target.value)}
                placeholder="Search by name, city, specialty or language…"
                aria-label="Search advocates to sign in as"
              />
            </div>
            {pickerError && (
              <div className="alert alert-error" role="alert">
                <Icon name="alert" size={18} />
                <div>
                  {pickerError}{" "}
                  <button type="button" className="text-btn" onClick={() => window.location.reload()}>
                    Retry
                  </button>
                </div>
              </div>
            )}
            {pickerLoading ? (
              <div className="skeleton skeleton-block" />
            ) : pickerResults.length === 0 ? (
              <p className="muted">No advocate matches “{pickerSearch}”.</p>
            ) : (
              <ul className="signin-list">
                {pickerResults.map((lawyer) => (
                  <li key={lawyer.id}>
                    <button type="button" className="signin-row" onClick={() => signIn(lawyer.id)}>
                      <Avatar name={lawyer.name} seed={lawyer.id} size="sm" />
                      <span className="signin-row-main">
                        <strong>{lawyer.name}</strong>
                        <em>
                          {lawyer.firm} · {lawyer.city}
                        </em>
                      </span>
                      <span className="signin-row-tags">
                        {lawyer.specialty_labels.slice(0, 2).map((label) => (
                          <Pill key={label} tone="outline">
                            {label}
                          </Pill>
                        ))}
                      </span>
                      <span className="signin-row-fee">
                        {lawyer.consultation_fee === 0 ? "Free" : inr(lawyer.consultation_fee)}
                      </span>
                      <Icon name="arrow-right" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <DisclaimerNote subtle />
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Portal shell
  // -------------------------------------------------------------------------
  const lawyer = overview?.lawyer || null;
  const stats = overview?.stats || null;
  const distKeys = ["5", "4", "3", "2", "1"];

  return (
    <div className="container page-pad portal-page">
      <PageHeader
        eyebrow="Feature 26 · Lawyer portal"
        title={lawyer ? `Welcome, ${lawyer.name}` : "Lawyer portal"}
        lead={
          lawyer
            ? `${lawyer.firm} · ${lawyer.city}, ${lawyer.state} · ${lawyer.years_experience} years of practice. Everything below is live demo data.`
            : "Loading your workspace…"
        }
        actions={
          <div className="portal-session">
            <label className="portal-switch">
              <span className="field-label">Signed in as</span>
              <select
                className="select select-sm"
                value={lawyerId}
                onChange={(event) => signIn(event.target.value)}
                aria-label="Switch demo advocate"
              >
                {!pickerLawyers.some((item) => item.id === lawyerId) && (
                  <option value={lawyerId}>{lawyer?.name || lawyerId}</option>
                )}
                {pickerLawyers.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} — {item.city}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn btn-outline btn-sm" onClick={signOut}>
              <Icon name="logout" size={15} /> Sign out
            </button>
          </div>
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

      {/* Tabs */}
      <div className="portal-tabs" role="tablist" aria-label="Portal sections">
        {TABS.map((item) => {
          let badge: string | null = null;
          if (item.id === "leads" && stats && stats.new_leads > 0) badge = String(stats.new_leads);
          if (item.id === "bookings" && stats && stats.upcoming_consultations > 0) badge = String(stats.upcoming_consultations);
          return (
            <button
              type="button"
              key={item.id}
              role="tab"
              id={`portal-tab-${item.id}`}
              aria-selected={tab === item.id}
              aria-controls={`portal-panel-${item.id}`}
              className={`portal-tab${tab === item.id ? " is-active" : ""}`}
              onClick={() => setTab(item.id)}
            >
              <Icon name={item.icon} size={17} />
              <span>{item.label}</span>
              {badge && <span className="portal-tab-badge">{badge}</span>}
            </button>
          );
        })}
      </div>

      {/* Loading / error ---------------------------------------------------- */}
      {loading && !overview && (
        <div className="panel">
          <div className="skeleton-card">
            <div className="skeleton skeleton-avatar" />
            <div className="skeleton-lines">
              <div className="skeleton skeleton-line w-40" />
              <div className="skeleton skeleton-line w-70" />
              <div className="skeleton skeleton-line w-55" />
            </div>
          </div>
          <div className="stat-grid portal-stat-grid">
            {[0, 1, 2, 3].map((index) => (
              <div className="skeleton skeleton-block" key={index} />
            ))}
          </div>
        </div>
      )}

      {error && !overview && (
        <div className="empty-state">
          <span className="empty-icon">
            <Icon name="alert" size={26} />
          </span>
          <h3>We could not load this portal</h3>
          <p>{error}</p>
          <div className="empty-actions">
            <button type="button" className="btn btn-primary" onClick={() => void loadOverview(lawyerId)}>
              <Icon name="refresh" size={15} /> Try again
            </button>
            <button type="button" className="btn btn-outline" onClick={signOut}>
              Choose another advocate
            </button>
          </div>
        </div>
      )}

      {overview && lawyer && stats && (
        <>
          {/* ============================== OVERVIEW ============================== */}
          {tab === "overview" && (
            <div className="portal-panel" role="tabpanel" id="portal-panel-overview" aria-labelledby="portal-tab-overview">
              <section className="panel portal-hero">
                <Avatar name={lawyer.name} seed={lawyer.id} size="lg" />
                <div className="portal-hero-info">
                  <div className="profile-name-row">
                    <h2 className="portal-hero-name">{lawyer.name}</h2>
                    <Pill tone={lawyer.verified ? "green" : "rose"} icon={<Icon name={lawyer.verified ? "verified" : "alert"} size={13} />}>
                      {lawyer.verified ? "Verified (mock)" : "Not verified — hidden from matching"}
                    </Pill>
                    {lawyer.fee_tier === "legal_aid" && <Pill tone="green">Free legal aid</Pill>}
                  </div>
                  <p className="portal-hero-sub">
                    {lawyer.specialty_labels.slice(0, 3).join(" · ")} · Speaks {lawyer.language_names.join(", ")}
                  </p>
                  <div className="portal-hero-meta">
                    <Stars rating={stats.rating_avg} count={stats.rating_count} size={15} showValue />
                    <span className="dot-sep">·</span>
                    <span>{lawyer.consultation_fee === 0 ? "Free consultations" : `${inr(lawyer.consultation_fee)} per consultation`}</span>
                    <span className="dot-sep">·</span>
                    <span>Replies in ~{lawyer.response_time_hours}h</span>
                  </div>
                </div>
                <div className="portal-hero-actions">
                  <Link href={`/lawyers/${lawyer.id}`} className="btn btn-outline btn-sm">
                    <Icon name="external" size={15} /> View public profile
                  </Link>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab("profile")}>
                    <Icon name="user" size={15} /> Edit profile
                  </button>
                </div>
              </section>

              <div className="stat-grid portal-stat-grid">
                <div className="stat-card stat-plum">
                  <span className="stat-card-icon">
                    <Icon name="mail" size={19} />
                  </span>
                  <span className="stat-card-label">New leads</span>
                  <strong className="stat-card-value">{stats.new_leads}</strong>
                  <span className="stat-card-sub">
                    {stats.total_leads} total · {stats.high_urgency_leads} high urgency open
                  </span>
                </div>
                <div className="stat-card stat-teal">
                  <span className="stat-card-icon">
                    <Icon name="calendar" size={19} />
                  </span>
                  <span className="stat-card-label">Upcoming consultations</span>
                  <strong className="stat-card-value">{stats.upcoming_consultations}</strong>
                  <span className="stat-card-sub">
                    {stats.pending_payment_bookings} awaiting payment · {stats.completed_consultations} completed
                  </span>
                </div>
                <div className="stat-card stat-marigold">
                  <span className="stat-card-icon">
                    <Icon name="lock" size={19} />
                  </span>
                  <span className="stat-card-label">Held in mock escrow</span>
                  <strong className="stat-card-value">{inr(stats.escrow_held_gross)}</strong>
                  <span className="stat-card-sub">{inr(stats.escrow_held_payout)} will be your payout on release</span>
                </div>
                <div className="stat-card stat-green">
                  <span className="stat-card-icon">
                    <Icon name="wallet" size={19} />
                  </span>
                  <span className="stat-card-label">Released earnings</span>
                  <strong className="stat-card-value">{inr(stats.released_earnings)}</strong>
                  <span className="stat-card-sub">{inr(stats.platform_commission_paid)} platform commission paid so far</span>
                </div>
                <div className="stat-card stat-rose">
                  <span className="stat-card-icon">
                    <Icon name="star" size={19} />
                  </span>
                  <span className="stat-card-label">Client rating</span>
                  <strong className="stat-card-value">{stats.rating_avg.toFixed(2)} ★</strong>
                  <span className="stat-card-sub">{pluralize(stats.rating_count, "review")} · 15% of match score</span>
                </div>
                <div className="stat-card stat-teal">
                  <span className="stat-card-icon">
                    <Icon name="briefcase" size={19} />
                  </span>
                  <span className="stat-card-label">All bookings</span>
                  <strong className="stat-card-value">{stats.total_bookings}</strong>
                  <span className="stat-card-sub">
                    {stats.cancelled_bookings} cancelled · {stats.accepted_leads} leads in progress
                  </span>
                </div>
              </div>

              <div className="portal-overview-grid">
                <section className="panel">
                  <div className="panel-head-row">
                    <div>
                      <h3 className="panel-title">Latest leads</h3>
                      <p className="panel-sub">Newest enquiries land here first.</p>
                    </div>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab("leads")}>
                      Open inbox <Icon name="arrow-right" size={15} />
                    </button>
                  </div>
                  {overview.leads.length === 0 ? (
                    <div className="mini-empty">
                      <Icon name="mail" size={22} />
                      <p>
                        No leads yet. Create one from{" "}
                        <Link href="/match" className="text-link">
                          Find a lawyer
                        </Link>{" "}
                        by sharing an intake, or from the{" "}
                        <Link href="/test" className="text-link">
                          test page
                        </Link>
                        .
                      </p>
                    </div>
                  ) : (
                    <ul className="mini-lead-list">
                      {overview.leads.slice(0, 4).map((lead) => (
                        <li key={lead.id}>
                          <button type="button" className="mini-lead" onClick={() => setTab("leads")}>
                            <span className="mini-lead-main">
                              <strong>
                                {lead.client_name || "Anonymous client"}{" "}
                                <span className="muted small">· {lead.id}</span>
                              </strong>
                              <em>
                                {purposeLabel(lead.purpose)} · {lead.issue_labels.slice(0, 2).join(", ") || "General"}
                              </em>
                            </span>
                            <span className="mini-lead-tags">
                              <Pill tone={toneForUrgency(lead.urgency)}>{lead.urgency}</Pill>
                              <Pill tone={toneForStatus(lead.status)}>{titleForStatus(lead.status)}</Pill>
                              <span className="muted small">{formatAge(lead.created_at)}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="panel">
                  <div className="panel-head-row">
                    <div>
                      <h3 className="panel-title">Next consultations</h3>
                      <p className="panel-sub">Complete a confirmed booking to release escrow.</p>
                    </div>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab("bookings")}>
                      Open bookings <Icon name="arrow-right" size={15} />
                    </button>
                  </div>
                  {overview.bookings.length === 0 ? (
                    <div className="mini-empty">
                      <Icon name="calendar" size={22} />
                      <p>
                        No bookings yet.{" "}
                        <Link href={`/booking?lawyer=${encodeURIComponent(lawyer.id)}`} className="text-link">
                          Book a slot as a client
                        </Link>{" "}
                        to watch the mock escrow flow.
                      </p>
                    </div>
                  ) : (
                    <ul className="mini-booking-list">
                      {overview.bookings.slice(0, 4).map((booking) => (
                        <li key={booking.id}>
                          <div className="mini-booking-main">
                            <strong>
                              {formatSlotDate(booking.slot_date)} · {booking.slot_time}
                            </strong>
                            <em>
                              {booking.id} · {booking.mode_label} · {booking.purpose_label}
                            </em>
                          </div>
                          <div className="mini-booking-meta">
                            <strong>{inr(booking.fee)}</strong>
                            <span className="mini-booking-pills">
                              <Pill tone={toneForStatus(booking.status)}>{titleForStatus(booking.status)}</Pill>
                              <Pill tone={toneForStatus(booking.payment_status)}>{titleForStatus(booking.payment_status)}</Pill>
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              <section className="panel commission-panel">
                <div className="panel-head-row">
                  <div>
                    <p className="panel-eyebrow">Commission policy</p>
                    <h3 className="panel-title">Transparent mock commission — deducted from your fee on release</h3>
                  </div>
                </div>
                <div className="commission-grid">
                  {overview.commission_policy.map((policy) => (
                    <div className="commission-tile" key={policy.label}>
                      <strong>{policy.rate_percent}%</strong>
                      <span>{policy.label}</span>
                    </div>
                  ))}
                  <div className="commission-tile commission-tile-total">
                    <strong>{inr(stats.released_earnings)}</strong>
                    <span>Released earnings so far</span>
                  </div>
                  <div className="commission-tile commission-tile-total">
                    <strong>{inr(stats.escrow_held_payout)}</strong>
                    <span>Your payout waiting in escrow</span>
                  </div>
                </div>
                <p className="field-hint">
                  Example: a ₹1,200 consultation holds ₹1,200 in escrow. On completion, 15% (₹180) is
                  platform commission and ₹1,020 is released to the advocate. Free legal-aid bookings
                  have 0% commission and no payment step.
                </p>
              </section>
            </div>
          )}

          {/* ================================ LEADS =============================== */}
          {tab === "leads" && (
            <div className="portal-panel" role="tabpanel" id="portal-panel-leads" aria-labelledby="portal-tab-leads">
              <div className="panel leads-toolbar">
                <div>
                  <h3 className="panel-title">Lead inbox</h3>
                  <p className="panel-sub">
                    {overview.leads.length === 0
                      ? "No leads yet."
                      : `${overview.leads.length} lead${overview.leads.length === 1 ? "" : "s"} · ${stats.high_urgency_leads} high-urgency open`}
                  </p>
                </div>
                <div className="lead-filters" role="group" aria-label="Filter leads by status">
                  <button
                    type="button"
                    className={`chip-btn${leadFilter === "all" ? " is-selected" : ""}`}
                    onClick={() => setLeadFilter("all")}
                  >
                    All ({overview.leads.length})
                  </button>
                  {LEAD_STATUSES.map((status) => {
                    const count = overview.leads.filter((lead) => lead.status === status).length;
                    return (
                      <button
                        type="button"
                        key={status}
                        className={`chip-btn${leadFilter === status ? " is-selected" : ""}`}
                        onClick={() => setLeadFilter(status)}
                      >
                        {titleForStatus(status)} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              {overview.leads.length === 0 && (
                <div className="empty-state">
                  <span className="empty-icon">
                    <Icon name="mail" size={26} />
                  </span>
                  <h3>No leads in your inbox yet</h3>
                  <p>
                    When a client shares a structured intake summary with you from the matcher or your
                    profile, it appears here with urgency cues and a WhatsApp / call link. Try it from
                    the{" "}
                    <Link href="/match" className="text-link">
                      matcher
                    </Link>{" "}
                    or create a sample lead on the{" "}
                    <Link href="/test" className="text-link">
                      test page
                    </Link>
                    .
                  </p>
                </div>
              )}

              {overview.leads.length > 0 && filteredLeads.length === 0 && (
                <div className="empty-state empty-state-sm">
                  <h3>No leads with status “{titleForStatus(leadFilter)}”</h3>
                  <p>Choose another status or view all leads.</p>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setLeadFilter("all")}>
                    Show all leads
                  </button>
                </div>
              )}

              <div className="lead-list">
                {filteredLeads.map((lead) => (
                  <article className={`lead-card${lead.urgency === "high" ? " is-urgent" : ""}`} key={lead.id}>
                    <header className="lead-head">
                      <div className="lead-head-main">
                        <Avatar name={lead.client_name || "Anonymous"} seed={lead.id} size="sm" />
                        <div>
                          <div className="lead-name-row">
                            <h4>{lead.client_name || "Anonymous client"}</h4>
                            <span className="muted small">{lead.id}</span>
                          </div>
                          <p className="lead-sub">
                            {lead.contact ? (
                              <>
                                <Icon name="phone" size={13} /> {lead.contact} ·{" "}
                              </>
                            ) : (
                              "No contact shared · "
                            )}
                            {lead.preferred_mode_label}
                            {lead.preferred_time ? ` · prefers ${lead.preferred_time}` : ""} · via{" "}
                            {formatDateTime(lead.created_at)}
                          </p>
                        </div>
                      </div>
                      <div className="lead-pills">
                        <Pill tone={toneForUrgency(lead.urgency)} icon={lead.urgency === "high" ? <Icon name="alert" size={12} /> : undefined}>
                          {lead.urgency === "high" ? "High urgency" : `${lead.urgency} urgency`}
                        </Pill>
                        <Pill tone="plum">{purposeLabel(lead.purpose)}</Pill>
                        <Pill tone={toneForStatus(lead.status)}>{titleForStatus(lead.status)}</Pill>
                      </div>
                    </header>

                    <div className="lead-body">
                      <div className="lead-quote">
                        <Icon name="chat" size={16} />
                        <p>{lead.query || "No story text was shared — see the structured summary below."}</p>
                      </div>

                      <div className="lead-tags">
                        {lead.issue_labels.length > 0 ? (
                          lead.issue_labels.map((label) => (
                            <Pill key={label} tone="outline">
                              {label}
                            </Pill>
                          ))
                        ) : (
                          <Pill tone="neutral">General enquiry</Pill>
                        )}
                        {lead.language_name && (
                          <Pill tone="teal" icon={<Icon name="chat" size={12} />}>
                            {lead.language_name}
                          </Pill>
                        )}
                        {lead.city && (
                          <Pill tone="marigold" icon={<Icon name="pin" size={12} />}>
                            {lead.city}
                          </Pill>
                        )}
                        {lead.message && (
                          <Pill tone="neutral" icon={<Icon name="file" size={12} />}>
                            Has extra note
                          </Pill>
                        )}
                      </div>

                      {lead.message && (
                        <p className="lead-note">
                          <strong>Extra note from client:</strong> {lead.message}
                        </p>
                      )}

                      <details className="lead-summary">
                        <summary>
                          <Icon name="file" size={15} /> View structured intake summary shared by the client
                        </summary>
                        <pre className="summary-box">{lead.summary_text}</pre>
                      </details>
                    </div>

                    <footer className="lead-foot">
                      <div className="lead-contact-actions">
                        <a
                          className="btn btn-whatsapp btn-sm"
                          href={lead.whatsapp_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Icon name="whatsapp" size={15} /> Open WhatsApp with summary
                        </a>
                        <a className="btn btn-outline btn-sm" href={lead.call_url}>
                          <Icon name="phone" size={15} /> Call {lead.contact || "client"}
                        </a>
                      </div>
                      <div className="lead-status-actions" role="group" aria-label={`Update status for ${lead.id}`}>
                        {LEAD_ACTIONS.map((action) => {
                          const isCurrent = lead.status === action.status;
                          const isDone =
                            action.status === "contacted" &&
                            ["contacted", "accepted", "consulted", "closed"].includes(lead.status);
                          return (
                            <button
                              type="button"
                              key={action.status}
                              className={`btn ${action.variant}`}
                              disabled={isCurrent || isDone || busyLeadId === lead.id}
                              onClick={() => void handleLeadStatus(lead, action.status)}
                            >
                              {busyLeadId === lead.id ? "Saving…" : isCurrent ? `✓ ${action.label}` : action.label}
                            </button>
                          );
                        })}
                      </div>
                    </footer>
                  </article>
                ))}
              </div>
              <p className="field-hint">
                Status changes are saved to the shared demo database immediately. Accepted leads also
                update automatically when the client books a consultation linked to the intake.
              </p>
            </div>
          )}

          {/* ============================== BOOKINGS ============================== */}
          {tab === "bookings" && (
            <div className="portal-panel" role="tabpanel" id="portal-panel-bookings" aria-labelledby="portal-tab-bookings">
              <div className="stat-grid earnings-grid">
                <div className="stat-card stat-marigold">
                  <span className="stat-card-icon">
                    <Icon name="lock" size={19} />
                  </span>
                  <span className="stat-card-label">Escrow held (gross)</span>
                  <strong className="stat-card-value">{inr(stats.escrow_held_gross)}</strong>
                  <span className="stat-card-sub">Your payout on release: {inr(stats.escrow_held_payout)}</span>
                </div>
                <div className="stat-card stat-green">
                  <span className="stat-card-icon">
                    <Icon name="wallet" size={19} />
                  </span>
                  <span className="stat-card-label">Released earnings</span>
                  <strong className="stat-card-value">{inr(stats.released_earnings)}</strong>
                  <span className="stat-card-sub">Net payout after platform commission</span>
                </div>
                <div className="stat-card stat-teal">
                  <span className="stat-card-icon">
                    <Icon name="rupee" size={19} />
                  </span>
                  <span className="stat-card-label">Commission paid</span>
                  <strong className="stat-card-value">{inr(stats.platform_commission_paid)}</strong>
                  <span className="stat-card-sub">12% up to ₹1,000 · 15% above ₹1,000 · 0% free</span>
                </div>
              </div>

              {overview.bookings.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-icon">
                    <Icon name="calendar" size={26} />
                  </span>
                  <h3>No bookings yet</h3>
                  <p>
                    Bookings appear here as soon as a client picks a slot with you. Paid bookings stay
                    in mock escrow until you mark the consultation complete.
                  </p>
                  <Link href={`/booking?lawyer=${encodeURIComponent(lawyer.id)}`} className="btn btn-primary">
                    <Icon name="calendar" size={16} /> Book a demo slot as a client
                  </Link>
                </div>
              ) : (
                <div className="booking-list">
                  {overview.bookings.map((booking) => {
                    const busy = busyBookingId === booking.id;
                    const isPaid = booking.payment_status === "escrow_held";
                    const canComplete = booking.status === "confirmed";
                    const canCancel = booking.status === "pending_payment" || booking.status === "confirmed";
                    return (
                      <article className="portal-booking-card" key={booking.id}>
                        <div className="portal-booking-top">
                          <div className="portal-booking-when">
                            <span className="portal-booking-date">
                              <Icon name="calendar" size={17} />
                              {formatSlotDate(booking.slot_date)} · {booking.slot_time}
                            </span>
                            <span className="muted small">
                              {booking.id} · booked {formatAge(booking.created_at)} · {booking.mode_label} ·{" "}
                              {booking.mode === "video" ? "Video call" : booking.mode === "phone" ? "Phone call" : "In person"}
                            </span>
                          </div>
                          <div className="lead-pills">
                            <Pill tone={toneForStatus(booking.status)}>{titleForStatus(booking.status)}</Pill>
                            <Pill tone={toneForStatus(booking.payment_status)}>
                              {booking.payment_status === "escrow_held" ? "Fee in escrow" : titleForStatus(booking.payment_status)}
                            </Pill>
                          </div>
                        </div>

                        <div className="portal-booking-body">
                          <div className="booking-money">
                            <div>
                              <span className="fact-label">Client pays</span>
                              <strong>{inr(booking.fee)}</strong>
                            </div>
                            <span className="money-op">−</span>
                            <div>
                              <span className="fact-label">Commission ({booking.commission_percent}%)</span>
                              <strong>{inr(booking.commission_amount)}</strong>
                            </div>
                            <span className="money-op">=</span>
                            <div className="money-payout">
                              <span className="fact-label">Your payout</span>
                              <strong>{inr(booking.lawyer_payout)}</strong>
                            </div>
                          </div>
                          <dl className="portal-booking-meta">
                            <div>
                              <dt>Purpose</dt>
                              <dd>{booking.purpose_label || purposeLabel(booking.purpose)}</dd>
                            </div>
                            <div>
                              <dt>Intake lead</dt>
                              <dd>{booking.lead_id || "—"}</dd>
                            </div>
                            <div>
                              <dt>Payment</dt>
                              <dd>
                                {booking.payment && booking.payment.status !== "failed" && booking.payment.txn_ref ? (
                                  <span className="mono">{booking.payment.txn_ref}</span>
                                ) : booking.payment && booking.payment.status === "failed" ? (
                                  "Last attempt failed (retryable)"
                                ) : booking.payment_status === "not_required" ? (
                                  "Not needed (free)"
                                ) : (
                                  "Not paid yet"
                                )}
                              </dd>
                            </div>
                            {booking.payment?.upi_id && (
                              <div>
                                <dt>UPI ID (mock)</dt>
                                <dd>{booking.payment.upi_id}</dd>
                              </div>
                            )}
                          </dl>
                          {booking.notes && (
                            <p className="lead-note">
                              <strong>Client note:</strong> {booking.notes}
                            </p>
                          )}
                        </div>

                        {booking.status === "completed" && (
                          <div className="escrow-released-note">
                            <Icon name="check" size={15} />
                            <span>
                              {booking.payment_status === "released"
                                ? `Escrow released: ${inr(booking.lawyer_payout)} paid out to you, ${inr(booking.commission_amount)} platform commission.`
                                : "Free legal-aid consultation completed. No payment or commission involved."}
                            </span>
                          </div>
                        )}
                        {booking.status === "cancelled" && (
                          <div className="escrow-released-note is-cancelled">
                            <Icon name="refresh" size={15} />
                            <span>
                              {booking.payment_status === "refunded"
                                ? `Cancelled and refunded: ${inr(booking.fee)} returned to the client's UPI ID (mock). Commission not charged.`
                                : "Cancelled before payment. Nothing was charged."}
                            </span>
                          </div>
                        )}
                        {booking.status === "pending_payment" && (
                          <div className="escrow-released-note is-pending">
                            <Icon name="clock" size={15} />
                            <span>
                              Waiting for the client to complete the mock UPI payment
                              {booking.payment_status === "failed" ? " — their last attempt failed, so they can retry." : "."}
                            </span>
                          </div>
                        )}

                        {(canComplete || canCancel || booking.status === "completed") && (
                          <footer className="portal-booking-actions">
                            {canComplete && (
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={busy}
                                onClick={() => void handleComplete(booking)}
                              >
                                <Icon name="check" size={16} />
                                {busy
                                  ? "Releasing escrow…"
                                  : isPaid
                                    ? `Mark complete & release ${inr(booking.lawyer_payout)}`
                                    : "Mark consultation complete"}
                              </button>
                            )}
                            {canCancel && (
                              <button
                                type="button"
                                className="btn btn-outline danger-text"
                                disabled={busy}
                                onClick={() => void handleCancel(booking)}
                              >
                                <Icon name="x" size={15} />
                                {isPaid ? `Cancel & refund ${inr(booking.fee)} (mock)` : "Cancel booking"}
                              </button>
                            )}
                            {booking.status === "completed" && (
                              <Link
                                href={`/ratings?lawyer=${encodeURIComponent(lawyer.id)}&booking=${encodeURIComponent(booking.id)}`}
                                className="btn btn-outline btn-sm"
                              >
                                <Icon name="star" size={15} /> Open client review form for this booking
                              </Link>
                            )}
                          </footer>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
              <p className="field-hint">
                Demo shortcut: the client does not need to wait for the appointment date. Mark a
                confirmed booking complete here to release escrow; the client can then rate that
                specific consultation on the Reviews page.
              </p>
            </div>
          )}

          {/* =============================== PROFILE ============================== */}
          {tab === "profile" && profileForm && (
            <div className="portal-panel" role="tabpanel" id="portal-panel-profile" aria-labelledby="portal-tab-profile">
              <div className="profile-editor-grid">
                <div className="panel profile-editor-main">
                  <div className="panel-head-row">
                    <div>
                      <p className="panel-eyebrow">Public profile editor</p>
                      <h3 className="panel-title">What clients see in matching and on your profile</h3>
                      <p className="panel-sub">
                        Changes go live immediately — including the match score and filters for new
                        searches.
                      </p>
                    </div>
                    <Pill tone={dirty ? "marigold" : "neutral"}>{dirty ? "Unsaved changes" : "No unsaved changes"}</Pill>
                  </div>

                  <label className="field">
                    <span className="field-label">About / bio</span>
                    <textarea
                      className="textarea"
                      rows={5}
                      maxLength={1200}
                      value={profileForm.bio}
                      onChange={(event) => setProfileForm({ ...profileForm, bio: event.target.value })}
                    />
                    <span className="field-hint">{profileForm.bio.length}/1200 characters · shown on your public profile.</span>
                  </label>

                  <div className="form-grid three">
                    <label className="field">
                      <span className="field-label">City</span>
                      <select
                        className="select"
                        value={profileForm.city}
                        onChange={(event) => setProfileForm({ ...profileForm, city: event.target.value })}
                      >
                        {(taxonomy?.cities || []).map((cityInfo) => (
                          <option key={cityInfo.name} value={cityInfo.name}>
                            {cityInfo.name}, {cityInfo.state}
                          </option>
                        ))}
                        {!taxonomy?.cities.some((cityInfo) => cityInfo.name === profileForm.city) && (
                          <option value={profileForm.city}>{profileForm.city}</option>
                        )}
                      </select>
                    </label>
                    <label className="field">
                      <span className="field-label">Consultation fee (₹)</span>
                      <input
                        className="input"
                        type="number"
                        min={0}
                        max={100000}
                        step={50}
                        value={profileForm.consultation_fee}
                        onChange={(event) => setProfileForm({ ...profileForm, consultation_fee: event.target.value })}
                      />
                      <span className="field-hint">₹0 becomes a free legal-aid listing. Above ₹1,000 → 15% commission.</span>
                    </label>
                    <label className="field">
                      <span className="field-label">Response time (hours)</span>
                      <input
                        className="input"
                        type="number"
                        min={0.5}
                        max={168}
                        step={0.5}
                        value={profileForm.response_time_hours}
                        onChange={(event) => setProfileForm({ ...profileForm, response_time_hours: event.target.value })}
                      />
                      <span className="field-hint">Typical first reply, shown on match cards.</span>
                    </label>
                  </div>

                  <label className="switch-row profile-switch">
                    <input
                      type="checkbox"
                      checked={profileForm.accepts_pro_bono}
                      onChange={(event) => setProfileForm({ ...profileForm, accepts_pro_bono: event.target.checked })}
                    />
                    <span className="switch-ui" aria-hidden="true" />
                    <span>
                      <strong>Accept pro-bono / legal-aid matters</strong>
                      <em>Clients who qualify for legal aid see you as ₹0 and your fee filter treats you as free.</em>
                    </span>
                  </label>

                  <div className="editor-section">
                    <span className="field-label">Services offered (purpose filter)</span>
                    <div className="chip-cloud">
                      {(taxonomy?.purposes || []).map((purpose) => {
                        const active = profileForm.services.includes(purpose.id);
                        return (
                          <button
                            type="button"
                            key={purpose.id}
                            className={`select-chip select-chip-lg${active ? " is-selected" : ""}`}
                            aria-pressed={active}
                            title={purpose.description}
                            onClick={() =>
                              setProfileForm({ ...profileForm, services: toggleValue(profileForm.services, purpose.id) })
                            }
                          >
                            {active && <Icon name="check" size={13} />}
                            <PurposeIcon purpose={purpose.id} size={15} />
                            {purpose.label}
                          </button>
                        );
                      })}
                    </div>
                    <p className="field-hint">
                      A client is only matched with you for a purpose you offer here. Turning one off
                      removes you from that purpose&apos;s strict results.
                    </p>
                  </div>

                  <div className="editor-section">
                    <span className="field-label">Languages spoken</span>
                    <div className="chip-cloud">
                      {(taxonomy?.languages || []).map((lang) => {
                        const active = profileForm.languages.includes(lang.code);
                        return (
                          <button
                            type="button"
                            key={lang.code}
                            className={`select-chip${active ? " is-selected" : ""}`}
                            aria-pressed={active}
                            onClick={() =>
                              setProfileForm({ ...profileForm, languages: toggleValue(profileForm.languages, lang.code) })
                            }
                          >
                            {active && <Icon name="check" size={13} />}
                            {lang.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="editor-section">
                    <span className="field-label">Specialties</span>
                    <div className="chip-cloud">
                      {(taxonomy?.specialties || []).map((spec) => {
                        const active = profileForm.specialties.includes(spec.id);
                        return (
                          <button
                            type="button"
                            key={spec.id}
                            className={`select-chip${active ? " is-selected" : ""}`}
                            aria-pressed={active}
                            title={spec.description}
                            onClick={() =>
                              setProfileForm({
                                ...profileForm,
                                specialties: toggleValue(profileForm.specialties, spec.id),
                              })
                            }
                          >
                            {active && <Icon name="check" size={13} />}
                            {spec.short}
                          </button>
                        );
                      })}
                    </div>
                    <p className="field-hint">
                      Order matters for display, not score: every selected specialty carries its own
                      weight from the issue taxonomy.
                    </p>
                  </div>
                </div>

                <aside className="panel profile-editor-side">
                  <p className="panel-eyebrow">Consultation settings</p>

                  <div className="editor-section">
                    <span className="field-label">Consultation modes</span>
                    <div className="chip-cloud chip-cloud-tight">
                      {(taxonomy?.consultation_modes || []).map((mode) => {
                        const active = profileForm.consultation_modes.includes(mode.id);
                        return (
                          <button
                            type="button"
                            key={mode.id}
                            className={`select-chip${active ? " is-selected" : ""}`}
                            aria-pressed={active}
                            onClick={() =>
                              setProfileForm({
                                ...profileForm,
                                consultation_modes: toggleValue(profileForm.consultation_modes, mode.id),
                              })
                            }
                          >
                            {active && <Icon name="check" size={13} />}
                            {mode.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="editor-section">
                    <span className="field-label">Working days</span>
                    <div className="day-chip-row">
                      {DAYS.map((day) => {
                        const active = profileForm.working_days.includes(day);
                        return (
                          <button
                            type="button"
                            key={day}
                            className={`day-chip${active ? " is-selected" : ""}`}
                            aria-pressed={active}
                            onClick={() =>
                              setProfileForm({
                                ...profileForm,
                                working_days: toggleValue(profileForm.working_days, day),
                              })
                            }
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="editor-section">
                    <label className="field">
                      <span className="field-label">Time slots</span>
                      <input
                        className="input"
                        value={profileForm.slots}
                        onChange={(event) => setProfileForm({ ...profileForm, slots: event.target.value })}
                        placeholder="10:00 AM, 11:30 AM, 4:00 PM"
                      />
                      <span className="field-hint">Comma separated · shown as booking buttons.</span>
                    </label>
                  </div>

                  <div className="editor-summary">
                    <p className="panel-eyebrow">Preview</p>
                    <div className="editor-preview">
                      <Avatar name={lawyer.name} seed={lawyer.id} size="md" />
                      <div>
                        <strong>{lawyer.name}</strong>
                        <span>
                          {profileForm.city} ·{" "}
                          {Number(profileForm.consultation_fee) === 0
                            ? "Free legal aid"
                            : `${inr(Number(profileForm.consultation_fee) || 0)} consultation`}
                        </span>
                        <span>
                          {profileForm.languages.length} languages · {profileForm.specialties.length} specialties ·{" "}
                          {profileForm.services.length} services
                        </span>
                      </div>
                    </div>
                    {Number(profileForm.consultation_fee) > 0 && (
                      <p className="field-hint">
                        At this fee, platform commission is{" "}
                        {Number(profileForm.consultation_fee) <= 1000 ? "12%" : "15%"} on release.
                      </p>
                    )}
                  </div>

                  {profileError && (
                    <div className="alert alert-error" role="alert">
                      <Icon name="alert" size={18} />
                      <div>{profileError}</div>
                    </div>
                  )}

                  <div className="editor-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-block"
                      onClick={() => void handleSaveProfile()}
                      disabled={savingProfile || !dirty}
                    >
                      <Icon name="check" size={17} />
                      {savingProfile ? "Saving…" : dirty ? "Save changes — go live" : "Saved"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-block"
                      onClick={() => {
                        setProfileForm(formFromLawyer(lawyer));
                        setProfileError(null);
                      }}
                      disabled={savingProfile || !dirty}
                    >
                      <Icon name="refresh" size={15} /> Discard unsaved changes
                    </button>
                  </div>
                  <p className="field-hint">
                    Try adding a language you do not currently list, save, and run a match filtered by
                    that language and your city — you should now appear.
                  </p>
                </aside>
              </div>
            </div>
          )}

          {/* =============================== REVIEWS ============================== */}
          {tab === "reviews" && (
            <div className="portal-panel" role="tabpanel" id="portal-panel-reviews" aria-labelledby="portal-tab-reviews">
              <div className="portal-reviews-grid">
                <section className="panel rating-summary-card">
                  <p className="panel-eyebrow">Rating summary</p>
                  <div className="rating-big">
                    <strong>{overview.rating_summary.avg.toFixed(2)}</strong>
                    <div>
                      <Stars rating={overview.rating_summary.avg} size={17} />
                      <span>
                        {overview.rating_summary.count} client review{overview.rating_summary.count === 1 ? "" : "s"}
                      </span>
                    </div>
                  </div>
                  <div className="dist-list">
                    {distKeys.map((star) => {
                      const count = overview.rating_summary.distribution[star] || 0;
                      const pct = overview.rating_summary.count ? (count / overview.rating_summary.count) * 100 : 0;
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
                    <p>
                      Client rating is 15% of the match score: points = (average − 2.5) ÷ 2.5 × 15. A new
                      review changes your match rank on the very next search.
                    </p>
                  </div>
                </section>

                <section className="panel">
                  <div className="panel-head-row">
                    <div>
                      <h3 className="panel-title">Latest reviews</h3>
                      <p className="panel-sub">
                        {overview.reviews.length > 0
                          ? `Showing the ${overview.reviews.length} most recent reviews.`
                          : "No reviews yet."}
                      </p>
                    </div>
                    <Link href={`/lawyers/${lawyer.id}#reviews`} className="btn btn-outline btn-sm">
                      <Icon name="external" size={15} /> Public reviews page
                    </Link>
                  </div>
                  {overview.reviews.length === 0 ? (
                    <div className="mini-empty">
                      <Icon name="star" size={22} />
                      <p>Your first review will appear here as soon as a client rates a consultation.</p>
                    </div>
                  ) : (
                    <div className="review-list">
                      {overview.reviews.map((review) => (
                        <article className="review" key={review.id}>
                          <div className="review-head">
                            <Avatar name={review.reviewer_name || "Anonymous"} seed={`${lawyer.id}-${review.id}`} size="sm" />
                            <div className="review-who">
                              <strong>{review.reviewer_name || "Anonymous"}</strong>
                              <span>
                                {formatDate(review.created_at)} ·{" "}
                                {review.booking_id ? `verified consultation ${review.booking_id}` : "demo review"}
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
                </section>
              </div>
            </div>
          )}
        </>
      )}

      <DisclaimerNote subtle />
    </div>
  );
}

export default PortalClient;
