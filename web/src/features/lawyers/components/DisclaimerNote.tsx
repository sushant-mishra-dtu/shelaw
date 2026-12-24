import { Icon } from "./Icons";
import { DISCLAIMER } from "@/features/lawyers/lib/types";

export function DisclaimerNote({ subtle = false, className = "" }: { subtle?: boolean; className?: string }) {
  return (
    <p className={`disclaimer-note${subtle ? " disclaimer-subtle" : ""} ${className}`.trim()}>
      <Icon name="info" size={15} />
      <span>{DISCLAIMER}</span>
    </p>
  );
}

export function PageHeader({
  eyebrow,
  title,
  lead,
  actions,
}: {
  eyebrow?: string;
  title: string;
  lead?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="page-title">{title}</h1>
        {lead && <p className="page-lead">{lead}</p>}
      </div>
      {actions && <div className="page-head-actions">{actions}</div>}
    </div>
  );
}
