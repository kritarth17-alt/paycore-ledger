"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AccountsSection } from "@/components/AccountsSection";
import { ConcurrencyStormCard } from "@/components/ConcurrencyStormCard";
import { HeaderBar } from "@/components/HeaderBar";
import { LiveFeedsSection } from "@/components/LiveFeedsSection";
import { TransferTesterCard } from "@/components/TransferTesterCard";
import { fetchAccounts, fetchHealth, fetchOutbox, fetchTransfers, formatTime } from "@/lib/api";
import type {
  AccountResponse,
  HealthViewState,
  OutboxOverviewResponse,
  TransferSummaryResponse,
} from "@/lib/types";

const HEALTH_POLL_MS = 5000;
const DATA_POLL_MS = 2000;

export default function HomePage() {
  const [health, setHealth] = useState<HealthViewState>({
    backend: "CHECKING",
    postgres: "CHECKING",
    redis: "CHECKING",
    lastChecked: null,
  });
  const [accounts, setAccounts] = useState<AccountResponse[]>([]);
  const [transfers, setTransfers] = useState<TransferSummaryResponse[]>([]);
  const [outbox, setOutbox] = useState<OutboxOverviewResponse>({
    counts: { pending: 0, published: 0, failed: 0 },
    events: [],
  });
  const [lastSynced, setLastSynced] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const pollHealth = useCallback(async () => {
    try {
      const { data } = await fetchHealth();
      setHealth({
        backend: "UP",
        postgres: data.postgres === "UP" ? "UP" : "DOWN",
        redis: data.redis === "UP" ? "UP" : "DOWN",
        lastChecked: data.timestamp ?? new Date().toISOString(),
      });
    } catch {
      setHealth({
        backend: "DOWN",
        postgres: "DOWN",
        redis: "DOWN",
        lastChecked: new Date().toISOString(),
      });
    }
  }, []);

  const refreshData = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [accRes, txRes, outboxRes] = await Promise.allSettled([
        fetchAccounts(),
        fetchTransfers(),
        fetchOutbox(),
      ]);

      if (accRes.status === "fulfilled") {
        setAccounts(accRes.value);
      }
      if (txRes.status === "fulfilled") {
        setTransfers(txRes.value);
      }
      if (outboxRes.status === "fulfilled") {
        setOutbox(outboxRes.value);
      }
      setLastSynced(formatTime(new Date().toISOString()));
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void pollHealth();
    void refreshData();

    const healthTimer = setInterval(() => {
      void pollHealth();
    }, HEALTH_POLL_MS);

    const dataTimer = setInterval(() => {
      void refreshData();
    }, DATA_POLL_MS);

    return () => {
      clearInterval(healthTimer);
      clearInterval(dataTimer);
    };
  }, [pollHealth, refreshData]);

  const totalBalanceMinor = useMemo(
    () => accounts.reduce((sum, account) => sum + account.balanceMinor, 0),
    [accounts]
  );

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-slate-950">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.08),transparent_50%),radial-gradient(ellipse_at_bottom_right,rgba(56,189,248,0.05),transparent_45%)]" />

      <HeaderBar health={health} />

      <main className="relative mx-auto max-w-7xl space-y-6 px-5 py-6 sm:px-8 sm:py-8">
        <AccountsSection
          accounts={accounts}
          totalBalanceMinor={totalBalanceMinor}
          lastSynced={lastSynced}
          onRefresh={() => void refreshData()}
          isRefreshing={isRefreshing}
        />

        <section className="grid gap-5 lg:grid-cols-2">
          <TransferTesterCard accounts={accounts} onTransferComplete={refreshData} />
          <ConcurrencyStormCard accounts={accounts} onStormComplete={refreshData} />
        </section>

        <LiveFeedsSection transfers={transfers} outbox={outbox} />

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-4 text-[11px] text-slate-500">
          <span className="font-mono">
            PayCore Live Viva Dashboard · Polling: health 5s / ledger &amp; outbox 2s
          </span>
          <span className="font-mono">
            Conservation checks use integer minor units (BIGINT paise)
          </span>
        </footer>
      </main>
    </div>
  );
}
