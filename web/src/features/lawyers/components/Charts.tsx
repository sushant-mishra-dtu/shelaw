export interface BarItem {
  label: string;
  value: number;
  hint?: string;
}

export function BarList({
  items,
  color = "plum",
  emptyText = "No data yet.",
  showPercent = true,
}: {
  items: BarItem[];
  color?: "plum" | "teal" | "marigold" | "rose" | "green";
  emptyText?: string;
  showPercent?: boolean;
}) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const max = Math.max(1, ...items.map((item) => item.value));
  if (!total) return <p className="muted small">{emptyText}</p>;
  return (
    <div className="barlist">
      {items.map((item) => (
        <div className="barlist-row" key={item.label}>
          <span className="barlist-label" title={item.hint || item.label}>
            {item.label}
          </span>
          <span className="barlist-track" aria-hidden="true">
            <span className={`barlist-fill fill-${color}`} style={{ width: `${(item.value / max) * 100}%` }} />
          </span>
          <span className="barlist-value">
            {item.value}
            {showPercent && <em>{Math.round((item.value / total) * 100)}%</em>}
          </span>
        </div>
      ))}
    </div>
  );
}

export interface DonutItem {
  label: string;
  value: number;
  color: string;
}

export function Donut({
  items,
  centerLabel,
  centerSub,
}: {
  items: DonutItem[];
  centerLabel: string;
  centerSub?: string;
}) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 120 120" className="donut" role="img" aria-label={`${centerLabel} ${centerSub || ""}`}>
        <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--surface-2)" strokeWidth="16" />
        {total > 0 &&
          items.map((item) => {
            if (!item.value) return null;
            const length = (item.value / total) * circumference;
            const circle = (
              <circle
                key={item.label}
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth="16"
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 60 60)"
              />
            );
            offset += length;
            return circle;
          })}
        <text x="60" y="57" textAnchor="middle" className="donut-center">
          {centerLabel}
        </text>
        {centerSub && (
          <text x="60" y="73" textAnchor="middle" className="donut-sub">
            {centerSub}
          </text>
        )}
      </svg>
      <ul className="donut-legend">
        {items.map((item) => (
          <li key={item.label}>
            <span className="legend-dot" style={{ background: item.color }} />
            <span className="legend-label">{item.label}</span>
            <strong>{item.value}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
