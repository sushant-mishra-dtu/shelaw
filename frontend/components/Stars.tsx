import { Icon } from "./Icons";

function StarRow({ className, size }: { className: string; size: number }) {
  return (
    <span className={`stars-row ${className}`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Icon key={i} name="star" size={size} />
      ))}
    </span>
  );
}

export function Stars({
  rating,
  count,
  size = 16,
  showValue = false,
  className = "",
}: {
  rating: number;
  count?: number;
  size?: number;
  showValue?: boolean;
  className?: string;
}) {
  const safe = Math.max(0, Math.min(5, Number.isFinite(rating) ? rating : 0));
  const pct = (safe / 5) * 100;
  return (
    <span
      className={`stars ${className}`}
      role="img"
      aria-label={`${safe.toFixed(2)} out of 5 stars${count !== undefined ? ` from ${count} reviews` : ""}`}
    >
      <span className="stars-track">
        <StarRow className="stars-off" size={size} />
        <span className="stars-on" style={{ width: `${pct}%` }}>
          <StarRow className="stars-on-row" size={size} />
        </span>
      </span>
      {showValue && <span className="stars-value">{safe.toFixed(2)}</span>}
      {count !== undefined && <span className="stars-count">({count})</span>}
    </span>
  );
}
