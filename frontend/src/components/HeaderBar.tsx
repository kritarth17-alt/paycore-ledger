"use client";

import { GRAFANA_URL, REDPANDA_CONSOLE_URL } from "@/lib/api";
import type { HealthViewState, ServiceState } from "@/lib/types";

function HealthPill({ label, state }: { label: string; state: ServiceState }) {
  const palette =
    state === "UP"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
      : state === "DOWN"
      ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
      : "border-slate-700 bg-slate-900 text-slate-400";

  const dot =
    state === "UP"
      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
      : state === "DOWN"
      ? "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)]"
      : "bg-amber-400 animate-pulse";

  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${palette}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      <span>{label}</span>
      <span className="font-mono text-[10px] opacity-80">{state}</span>
    </span>
  );
}

function ExternalIcon() {
  return (
    <svg className="h-3.5 w-3.5 opacity-75" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M11 4h5v5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 4l-7 7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14 11v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function HeaderBar({ health }: { health: HealthViewState }) {
  return (
    <header className="sticky top-0 z-20 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <div className="flex items-center gap-3.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 shadow-inner">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" strokeLinejoin="round" />
              <path d="M8 12h8M12 8v8" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
              PayCore{" "}
              <span className="font-normal text-slate-400">
                — Idempotent Payment Ledger &amp; Outbox Engine
              </span>
            </h1>
            <p className="text-xs text-slate-500">
              Live Viva Control Plane · PostgreSQL ACID · Redis Lua · Redpanda Kafka
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <HealthPill label="Backend" state={health.backend} />
          <HealthPill label="PostgreSQL" state={health.postgres} />
          <HealthPill label="Redis" state={health.redis} />

          <div className="mx-1 hidden h-5 w-px bg-slate-800 sm:block" />

          <a
            href={REDPANDA_CONSOLE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-amber-500/50 hover:text-amber-300"
          >
            Redpanda Console
            <ExternalIcon />
          </a>
          <a
            href={GRAFANA_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300"
          >
            Grafana Metrics
            <ExternalIcon />
          </a>
        </div>
      </div>
    </header>
  );
}
