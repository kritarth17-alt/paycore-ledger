import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PayCore — Live Payment Ledger & Outbox Monitor",
  description: "Idempotent Payment Ledger & Event-Driven Outbox Engine observability dashboard",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#07090f] font-sans text-slate-100 antialiased selection:bg-emerald-500/20 selection:text-emerald-300">
        {children}
      </body>
    </html>
  );
}
