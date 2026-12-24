"use client";

import { useCallback, useEffect, useState } from "react";

type ServiceState = "UP" | "DOWN" | "CHECKING";

interface HealthPayload {
  status: string;
  postgres: "UP" | "DOWN";
  redis: "UP" | "DOWN";
  timestamp: string;
}

interface HealthViewState {
  backend: ServiceState;
  postgres: ServiceState;
  redis: ServiceState;
  lastChecked: string | null;
  error: string | null;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";
const POLL_INTERVAL_MS = 5000;

function StatusPill({ label, state, detail }: { label: string; state: ServiceState; detail: string }) {
  const styles =
    state === "UP"
      ? {
          ring: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
          dot: "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.85)]",
          badge: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
        }
      : state === "DOWN"
      ? {
          ring: "border-rose-500/30 bg-rose-500/10 text-rose-300",
          dot: "bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.85)]",
          badge: "bg-rose-500/20 text-rose-300 border-rose-500/40",
        }
      : {
          ring: "border-slate-700/80 bg-slate-800/40 text-slate-300",
          dot: "bg-amber-400 animate-pulse",
          badge: "bg-slate-700/50 text-slate-300 border-slate-600",
        };

  return (
    <div className={`flex items-center justify-between rounded-2xl border p-5 transition-colors ${styles.ring}`}>
      <div className="flex items-center gap-3.5">
        <span className={`h-3 w-3 rounded-full ${styles.dot}`} />
        <div>
          <p className="text-sm font-semibold tracking-wide text-slate-100">{label}</p>
          <p className="text-xs text-slate-400">{detail}</p>
        </div>
      </div>
      <span className={`rounded-full border px-3 py-1 font-mono text-xs font-semibold tracking-wider ${styles.badge}`}>
        {state}
      </span>
    </div>
  );
}

export default function HomePage() {
  const [health, setHealth] = useState<HealthViewState>({
    backend: "CHECKING",
    postgres: "CHECKING",
    redis: "CHECKING",
    lastChecked: null,
    error: null,
  });

  const pollHealth = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/health`, {
        cache: "no-store",
      });

      const payload: HealthPayload = await response.json();
      setHealth({
        backend: "UP",
        postgres: payload.postgres === "UP" ? "UP" : "DOWN",
        redis: payload.redis === "UP" ? "UP" : "DOWN",
        lastChecked: payload.timestamp ?? new Date().toISOString(),
        error: response.ok ? null : "One or more backing services reported DOWN",
      });
    } catch (err) {
      setHealth({
        backend: "DOWN",
        postgres: "DOWN",
        redis: "DOWN",
        lastChecked: new Date().toISOString(),
        error: err instanceof Error ? err.message : "Failed to reach PayCore backend",
      });
    }
  }, []);

  useEffect(() => {
    void pollHealth();
    const timer = setInterval(() => {
      void pollHealth();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [pollHealth]);

  const allHealthy =
    health.backend === "UP" && health.postgres === "UP" && health.redis === "UP";

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 py-12">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(16,185,129,0.10),transparent_48%),radial-gradient(circle_at_bottom_right,rgba(56,189,248,0.08),transparent_42%)]" />

      <div className="relative w-full max-w-3xl rounded-3xl border border-slate-800/80 bg-[#0d121d]/90 p-8 shadow-2xl backdrop-blur-xl sm:p-10">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/80 pb-6">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/90 px-3 py-1 text-xs font-medium text-slate-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Infrastructure Telemetry · 5s Polling
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              PayCore — Live Payment Ledger &amp; Outbox Monitor
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              Idempotent Ledger Core · Spring Boot 3.4 · PostgreSQL · Redis · Redpanda
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 font-mono text-xs font-semibold ${
              allHealthy
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : health.backend === "CHECKING"
                ? "border-slate-700 bg-slate-800 text-slate-300"
                : "border-rose-500/40 bg-rose-500/15 text-rose-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                allHealthy
                  ? "bg-emerald-400"
                  : health.backend === "CHECKING"
                  ? "bg-amber-400 animate-pulse"
                  : "bg-rose-500"
              }`}
            />
            {allHealthy ? "ALL SYSTEMS OPERATIONAL" : health.backend === "CHECKING" ? "PROBING..." : "DEGRADED"}
          </span>
        </div>

        <section className="mt-7 grid gap-4">
          <StatusPill
            label="Backend API"
            state={health.backend}
            detail={`${API_BASE_URL}/api/v1/health`}
          />
          <StatusPill
            label="PostgreSQL"
            state={health.postgres}
            detail="Primary ACID Ledger Store (port 5432)"
          />
          <StatusPill
            label="Redis"
            state={health.redis}
            detail="Idempotency Lock & Rate Cache (port 6379)"
          />
        </section>

        <footer className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-5 text-xs text-slate-400">
          <span className="font-mono">
            Last sync: {health.lastChecked ? new Date(health.lastChecked).toLocaleTimeString() : "pending"}
          </span>
          {health.error ? (
            <span className="font-mono text-rose-400">{health.error}</span>
          ) : (
            <button
              type="button"
              onClick={() => void pollHealth()}
              className="rounded-lg border border-slate-700/80 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300"
            >
              Refresh Now
            </button>
          )}
        </footer>
      </div>
    </main>
  );
}
