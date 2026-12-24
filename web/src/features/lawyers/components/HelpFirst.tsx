import Link from "next/link";
import { Icon } from "./Icons";

/** Shown before anything else when her words point to danger. These two numbers are real. */
export function HelpFirst() {
  return (
    <div className="alert alert-error" role="alert">
      <Icon name="alert" size={18} />
      <div>
        <strong>Are you in danger right now? Call for help first.</strong>
        <div className="help-first-links">
          <a className="btn btn-primary btn-sm" href="tel:112">
            Call 112 · emergency
          </a>
          <a className="btn btn-primary btn-sm" href="tel:181">
            Call 181 · women helpline
          </a>
          <Link className="btn btn-outline btn-sm" href="/emergency">
            More help near you
          </Link>
        </div>
      </div>
    </div>
  );
}
