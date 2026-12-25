"use client";

import { GRAFANA_URL, REDPANDA_CONSOLE_URL } from "@/lib/api";
import type { HealthViewState, ServiceState } from "@/lib/types";

function ServiceStatus({ label, state }: { label: string; state: ServiceState }) {
  const tone =
    state === "UP"
      ? "border-emerald-500/30 bg-emerald-950/40 text-emerald-300"
      : state === "DOWN"
      ? "border-rose-500/40 bg-rose-950/40 text-rose-300"
      : "border-[#222730] bg-[#111419] text-gray-300";

  const dot =
    state === "UP"
      ? "bg-emerald-400"
      : state === "DOWN"
      ? "bg-rose-500"
      : "bg-amber-400";

  return (
    <span className={`inline-flex items-center gap-2 rounded border px-2.5 py-1 text-xs font-medium ${tone}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
      <span>{label}</span>
      <span className="font-mono text-[11px]">{state}</span>
    </span>
  );
}

export function HeaderBar({ health }: { health: HealthViewState }) {
  return (
    <header className="sticky top-0 z-20 border-b border-[#222730] bg-[#0b0d10]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <div className="flex items-baseline gap-3">
          <h1 className="text-base font-semibold tracking-tight text-white sm:text-lg">
            PayCore
          </h1>
          <span className="text-xs text-gray-400">
            Payment Ledger &amp; Outbox Engine
          </span>
        </div>

        <nav aria-label="System status and external tools" className="flex flex-wrap items-center gap-2">
          <ServiceStatus label="API" state={health.backend} />
          <ServiceStatus label="Postgres" state={health.postgres} />
          <ServiceStatus label="Redis" state={health.redis} />

          <div className="mx-1 hidden h-4 w-px bg-[#222730] sm:block" aria-hidden="true" />

          <a
            href={REDPANDA_CONSOLE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[34px] items-center rounded border border-[#2e3542] bg-[#111419] px-3 py-1.5 text-xs font-medium text-gray-200 transition-colors hover:border-gray-500 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500"
          >
            Redpanda Console
          </a>
          <a
            href={GRAFANA_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[34px] items-center rounded border border-[#2e3542] bg-[#111419] px-3 py-1.5 text-xs font-medium text-gray-200 transition-colors hover:border-gray-500 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500"
          >
            Grafana
          </a>
        </nav>
      </div>
    </header>
  );
}
