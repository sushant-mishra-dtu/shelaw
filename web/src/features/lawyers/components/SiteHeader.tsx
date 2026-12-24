"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "./Icons";
import { Logo } from "./Logo";
import { forgetAll } from "@/features/lawyers/lib/storage";
import { DISCLAIMER } from "@/features/lawyers/lib/types";
import { onPanic } from "@/features/safety/crypto";

const NAV = [
  { href: "/", label: "SheLaw home" },
  { href: "/match", label: "Find a lawyer" },
  { href: "/lawyers", label: "Directory" },
  { href: "/ratings", label: "Reviews" },
  { href: "/portal/lawyer", label: "Lawyer portal" },
  { href: "/ngo", label: "NGO dashboard" },
  { href: "/lawyers/test", label: "Test page" },
];

export function SiteHeader() {
  const pathname = usePathname() || "/";
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // "Erase everything" also clears what these pages hold in memory.
  useEffect(() => onPanic(forgetAll), []);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="site-header">
      <div className="topbar">
        <div className="container topbar-inner">
          <span className="topbar-item">
            <Icon name="info" size={14} />
            {DISCLAIMER}
          </span>
          <span className="topbar-item topbar-muted">Demo · fictional advocates · mock UPI payments</span>
        </div>
      </div>
      <div className="nav-shell">
        <div className="container nav-inner">
          <Logo />
          <nav className={`main-nav${open ? " is-open" : ""}`} aria-label="Main navigation">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-link${isActive(item.href) ? " is-active" : ""}`}
                aria-current={isActive(item.href) ? "page" : undefined}
              >
                {item.label}
              </Link>
            ))}
            <Link href="/booking" className="btn btn-primary btn-sm nav-cta-mobile">
              Book a consultation
            </Link>
          </nav>
          <div className="nav-actions">
            <Link href="/booking" className="btn btn-primary btn-sm nav-cta-desktop">
              <Icon name="calendar" size={16} />
              Book a consultation
            </Link>
            <button
              type="button"
              className="icon-btn nav-toggle"
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
            >
              <Icon name={open ? "x" : "menu"} size={22} />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
