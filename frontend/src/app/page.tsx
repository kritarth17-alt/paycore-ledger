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
    <div className="min-h-screen bg-[#0b0d10]">
      <HeaderBar health={health} />

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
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

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#222730] pt-4 text-xs text-gray-400">
          <span className="font-mono">
            Polling: health 5s, ledger &amp; outbox 2s
          </span>
          <span className="font-mono">
            Balances stored in integer minor units (paise)
          </span>
        </footer>
      </main>
    </div>
  );
}
