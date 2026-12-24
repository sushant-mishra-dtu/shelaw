// Member 4's pages: lawyer matching, booking, reviews and the partner dashboards. They have their own look, kept inside
// .lawyers. The root layout around this one brings the lock, the disguises, "Leave now" and the wipe.
import type { ReactNode } from "react";
import { SiteFooter } from "@/features/lawyers/components/SiteFooter";
import { SiteHeader } from "@/features/lawyers/components/SiteHeader";
import "@/features/lawyers/lawyers.css";

export default function LawyersLayout({ children }: { children: ReactNode }) {
  return (
    <div className="lawyers">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="site-main">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
