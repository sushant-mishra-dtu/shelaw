import Link from "next/link";
import { Icon } from "./Icons";

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className={`logo${light ? " logo-light" : ""}`} aria-label="SheLaw home">
      <span className="logo-mark">
        <Icon name="scale" size={22} />
      </span>
      <span className="logo-text">
        <span className="logo-name">
          She<span>Law</span>
        </span>
        <span className="logo-sub">Lawyer Matching</span>
      </span>
    </Link>
  );
}
