"use client";

import { formatInr, formatMinorUnits } from "@/lib/api";
import type { AccountResponse } from "@/lib/types";

interface AccountsSectionProps {
  accounts: AccountResponse[];
  totalBalanceMinor: number;
  lastSynced: string | null;
  onRefresh: () => void;
  isRefreshing: boolean;
}

export function AccountsSection({
  accounts,
  totalBalanceMinor,
  lastSynced,
  onRefresh,
  isRefreshing,
}: AccountsSectionProps) {
  const hasNegativeBalance = accounts.some((account) => account.balanceMinor < 0);

  return (
    <section aria-labelledby="accounts-heading" className="rounded-lg border border-zinc-800 bg-zinc-900/50">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 px-5 py-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id="accounts-heading" className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Total System Balance
            </h2>
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${
                hasNegativeBalance
                  ? "border-rose-500/40 bg-rose-950/50 text-rose-300"
                  : "border-emerald-500/35 bg-emerald-950/40 text-emerald-300"
              }`}
            >
              {hasNegativeBalance ? "Imbalance detected" : "Double-entry balanced"}
            </span>
          </div>
          <div className="flex flex-wrap items-baseline gap-3">
            <p className="font-mono text-2xl font-semibold tracking-tight text-white tabular-nums sm:text-3xl">
              {formatInr(totalBalanceMinor)}
            </p>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">
              {formatMinorUnits(totalBalanceMinor)} minor units
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {lastSynced && (
            <span className="font-mono text-xs text-zinc-400">
              Synced {lastSynced}
            </span>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="min-h-[36px] rounded border border-zinc-700 bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-500 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500 disabled:opacity-50"
          >
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {accounts.length > 0 ? (
        <div className="grid divide-y divide-zinc-800 sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-5">
          {accounts.map((account) => (
            <div key={account.id} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-zinc-200">
                  {account.accountCode}
                </span>
                <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                  v{account.version}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-zinc-400">{account.ownerName}</p>
              <p className="mt-3 font-mono text-lg font-semibold text-white tabular-nums">
                {formatInr(account.balanceMinor)}
              </p>
              <p className="font-mono text-[11px] text-zinc-400 tabular-nums">
                {formatMinorUnits(account.balanceMinor)} {account.currency}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <div className="p-6 text-center text-xs text-zinc-400">
          No accounts loaded yet. Verify the backend is running on port 8080, then click Refresh.
        </div>
      )}
    </section>
  );
}
