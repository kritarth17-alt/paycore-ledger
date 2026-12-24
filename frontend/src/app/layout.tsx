import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PayCore — Idempotent Payment Ledger & Outbox Engine",
  description:
    "Live Viva Dashboard for double-entry ledger conservation, idempotency replays, Redis sliding-window rate limiting, and Redpanda outbox relay.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 font-sans text-slate-100 antialiased selection:bg-emerald-500/20 selection:text-emerald-300">
        {children}
      </body>
    </html>
  );
}
