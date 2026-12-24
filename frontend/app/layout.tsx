import type { Metadata, Viewport } from "next";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: {
    default: "SheLaw · Lawyer Matching",
    template: "%s · SheLaw",
  },
  description:
    "Find the right Indian lawyer for your situation with explainable top-3 matches, structured intake sharing, a ratings loop, lawyer portal, NGO dashboard and mock UPI escrow bookings. This is legal information, not legal advice.",
};

export const viewport: Viewport = {
  themeColor: "#3b1e45",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" className="site-main">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
