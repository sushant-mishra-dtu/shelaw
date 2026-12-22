// Minimal shared host. Member 6 can replace this file with the real app shell.
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SafetyRoot } from "@/features/safety/SafetyRoot";
import "./globals.css";

export const metadata: Metadata = { title: "SheLaw" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-stone-50 text-stone-900 antialiased">
        <SafetyRoot>{children}</SafetyRoot>
      </body>
    </html>
  );
}
