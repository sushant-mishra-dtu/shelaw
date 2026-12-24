import Link from "next/link";
import { inr } from "@/features/lawyers/lib/format";
import type { BreakdownItem, MatchedLawyer } from "@/features/lawyers/lib/types";
import { Avatar } from "./Avatar";
import { Icon } from "./Icons";
import { Pill } from "./Pill";
import { Stars } from "./Stars";

export const RELAX_LABELS: Record<string, string> = {
  location_state: "same state",
  location_any: "anywhere in India",
  fee_slack: "budget +25%",
  language: "any language",
  pro_bono: "paid advocates included",
  purpose: "related practice areas",
};

export function relaxLabel(code: string): string {
  return RELAX_LABELS[code] || code.replace(/_/g, " ");
}

const BAR_COLORS: Record<string, string> = {
  specialty: "plum",
  purpose: "teal",
  language: "teal",
  location: "marigold",
  fee: "marigold",
  rating: "rose",
};

function formatPoints(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function badgeTone(badge: string): "marigold" | "green" | "teal" | "neutral" {
  if (badge === "Top rated") return "marigold";
  if (badge === "Free legal aid") return "green";
  if (badge === "Accepts pro bono") return "teal";
  return "neutral";
}

function BreakdownRow({ item }: { item: BreakdownItem }) {
  const color = BAR_COLORS[item.key] || "plum";
  const width = item.active ? Math.max(item.fraction > 0 ? 3 : 0, item.fraction * 100) : 0;
  return (
    <div className={`bd-row${item.active ? "" : " is-inactive"}`}>
      <div className="bd-top">
        <span className="bd-label">{item.label}</span>
        <span className="bd-points">
          {item.active ? (
            <>
              <strong>{formatPoints(item.points)}</strong> / {formatPoints(item.max_points)} pts
            </>
          ) : (
            "Not counted"
          )}
        </span>
      </div>
      <div className="bd-track" aria-hidden="true">
        <span
          className={`bd-fill fill-${color}${item.fraction >= 0.999 ? " is-full" : ""}`}
          style={{ width: `${width}%` }}
        />
      </div>
      <p className="bd-detail">{item.detail}</p>
    </div>
  );
}

export function MatchCard({
  lawyer,
  legalAid,
  onShare,
}: {
  lawyer: MatchedLawyer;
  legalAid: boolean;
  onShare: (lawyer: MatchedLawyer) => void;
}) {
  const match = lawyer.match;
  const rank = match.rank;
  const rankLabel = rank === 1 ? "Best match" : rank === 2 ? "Strong match" : "Good match";
  const freeForYou = legalAid && lawyer.accepts_pro_bono && lawyer.consultation_fee > 0;

  return (
    <article className={`match-card${rank === 1 ? " is-top" : ""}`}>
      <div className="match-card-head">
        <div className="match-rank">
          <span className="rank-badge">#{rank}</span>
          <span className="rank-label">{rankLabel}</span>
          {match.relaxed_filters.length > 0 && (
            <Pill
              tone="marigold"
              icon={<Icon name="alert" size={12} />}
              title="This advocate was included after filters were widened"
            >
              Widened: {match.relaxed_filters.map(relaxLabel).join(", ")}
            </Pill>
          )}
        </div>
        <div className="match-score" aria-label={`Match score ${match.score} out of 100`}>
          <div className="score-ring" style={{ ["--pct" as string]: Math.min(100, Math.max(0, match.score)) }}>
            <span className="score-ring-value">{Math.round(match.score)}%</span>
          </div>
          <div className="match-score-meta">
            <strong>Match score</strong>
            <span>{formatPoints(match.score)} / 100</span>
          </div>
        </div>
      </div>

      <div className="match-profile">
        <Avatar name={lawyer.name} seed={lawyer.id} size="lg" />
        <div className="match-profile-info">
          <div className="match-name-row">
            <Link href={`/lawyers/${lawyer.id}`} className="match-name">
              {lawyer.name}
            </Link>
            <Pill tone="green" icon={<Icon name="verified" size={13} />}>
              Verified (mock)
            </Pill>
          </div>
          <p className="match-firm">
            {lawyer.firm} · {lawyer.city}, {lawyer.state}
          </p>
          <div className="match-rating-row">
            <Stars rating={lawyer.rating_avg} count={lawyer.rating_count} size={15} showValue />
            <span className="dot-sep">·</span>
            <span>{lawyer.years_experience} yrs experience</span>
            <span className="dot-sep">·</span>
            <span>Replies in ~{lawyer.response_time_hours}h</span>
          </div>
        </div>
      </div>

      <div className="match-tags">
        {lawyer.specialty_labels.map((label, index) => (
          <Pill key={label} tone={index === 0 ? "plum" : "outline"}>
            {label}
          </Pill>
        ))}
        {match.badges.map((badge) => (
          <Pill key={badge} tone={badgeTone(badge)}>
            {badge}
          </Pill>
        ))}
        {freeForYou && (
          <Pill tone="green" icon={<Icon name="heart" size={12} />}>
            Free for you
          </Pill>
        )}
      </div>

      <div className="match-facts">
        <div className="fact">
          <span className="fact-label">Consultation fee</span>
          <span className="fact-value">
            {lawyer.consultation_fee === 0 ? (
              <>
                <strong className="fee-free">Free legal aid</strong>
                <span className="fact-sub">No consultation fee</span>
              </>
            ) : freeForYou ? (
              <>
                <strong className="fee-free">₹0 for you</strong>
                <span className="fact-sub">
                  Listed {inr(lawyer.consultation_fee)} · accepts pro-bono
                </span>
              </>
            ) : (
              <>
                <strong>{inr(lawyer.consultation_fee)}</strong>
                <span className="fact-sub">{lawyer.fee_tier_label} · {lawyer.accepts_pro_bono ? "accepts pro bono" : "paid consultation"}</span>
              </>
            )}
          </span>
        </div>
        <div className="fact">
          <span className="fact-label">Languages</span>
          <span className="fact-value">
            <strong>{lawyer.language_names.slice(0, 3).join(", ")}</strong>
            {lawyer.language_names.length > 3 && (
              <span className="fact-sub">+{lawyer.language_names.length - 3} more</span>
            )}
          </span>
        </div>
        <div className="fact">
          <span className="fact-label">Consultations</span>
          <span className="fact-value">
            <strong>{lawyer.consultation_modes.map((m) => (m === "in_person" ? "In person" : m === "video" ? "Video" : "Phone")).join(", ")}</strong>
            <span className="fact-sub">{lawyer.courts[0] || lawyer.bar_council_state}</span>
          </span>
        </div>
      </div>

      <div className="match-why">
        <h4>Why this match</h4>
        <ul className="why-list">
          {match.reasons.map((reason) => (
            <li key={reason}>
              <Icon name="check" size={15} />
              <span>{reason}</span>
            </li>
          ))}
        </ul>
      </div>

      <details className="breakdown" open>
        <summary className="breakdown-summary">
          <span>Score breakdown</span>
          <span className="muted small">How the {formatPoints(match.score)} points were earned</span>
          <Icon name="chevron-down" size={18} className="summary-chevron" />
        </summary>
        <div className="breakdown-body">
          {match.breakdown.map((item) => (
            <BreakdownRow item={item} key={item.key} />
          ))}
        </div>
      </details>

      {match.relaxed_filters.length > 0 && (
        <div className="relax-note">
          <Icon name="alert" size={16} />
          <span>
            Included after widening filters: <strong>{match.relaxed_filters.map(relaxLabel).join(" → ")}</strong>.
            This match still clears every other filter you set — the tag shows exactly what was relaxed.
          </span>
        </div>
      )}

      <div className="match-actions">
        <button type="button" className="btn btn-primary" onClick={() => onShare(lawyer)}>
          <Icon name="whatsapp" size={17} />
          Share intake &amp; contact
        </button>
        <Link href={`/booking?lawyer=${encodeURIComponent(lawyer.id)}`} className="btn btn-outline">
          <Icon name="calendar" size={16} />
          Book consultation
        </Link>
        <Link href={`/lawyers/${lawyer.id}`} className="btn btn-ghost">
          View profile
          <Icon name="arrow-right" size={16} />
        </Link>
      </div>
    </article>
  );
}
