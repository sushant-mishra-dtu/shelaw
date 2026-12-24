import Link from "next/link";
import { Icon } from "./Icons";
import { Logo } from "./Logo";

const LINKS = [
  { href: "/", label: "SheLaw home" },
  { href: "/emergency", label: "Emergency help (112 / 181)" },
  { href: "/find-lawyer", label: "How lawyer matching works" },
  { href: "/match", label: "Find my top 3 matches" },
  { href: "/lawyers", label: "Advocate directory" },
  { href: "/booking", label: "Book & mock UPI payment" },
  { href: "/ratings", label: "Ratings & reviews" },
  { href: "/portal/lawyer", label: "Lawyer portal" },
  { href: "/ngo", label: "NGO dashboard" },
  { href: "/lawyers/test", label: "Standalone test page" },
];

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <Logo light />
          <p className="footer-tagline">
            Helping women find the right legal help with clarity, dignity and a transparent match score.
          </p>
          <p className="footer-disclaimer">
            <Icon name="info" size={16} />
            <span>
              <strong>This is legal information, not legal advice.</strong> SheLaw does not create an
              advocate–client relationship until you engage an advocate directly.
            </span>
          </p>
        </div>
        <div className="footer-col">
          <h3>Explore</h3>
          <ul>
            {LINKS.map((item) => (
              <li key={item.href}>
                <Link href={item.href}>{item.label}</Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="footer-col">
          <h3>Member 4 slice</h3>
          <ul className="footer-plain">
            <li>Feature 20 · Purpose classification</li>
            <li>Feature 21 · Specialty taxonomy</li>
            <li>Feature 22 · Filters</li>
            <li>Feature 23 · Top 3 explainable scores</li>
            <li>Feature 24 · Intake summary + share links</li>
            <li>Feature 25 · Ratings loop</li>
            <li>Feature 26 · Lawyer portal</li>
            <li>Feature 27 · Booking, UPI mock &amp; escrow</li>
          </ul>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>© 2026 SheLaw demo · FastAPI + SQLite + Next.js</span>
        <span>
          Every advocate, firm, review and phone number here is fictional. Payments are mock UPI and no
          real money moves.
        </span>
      </div>
    </footer>
  );
}
