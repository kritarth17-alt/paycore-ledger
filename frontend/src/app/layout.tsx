import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PayCore: Payment Ledger & Outbox Monitor",
  description:
    "Double-entry payment ledger, idempotency verification, rate limiting, and outbox relay monitor.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-zinc-950 font-sans text-zinc-100 antialiased selection:bg-emerald-500/20 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
