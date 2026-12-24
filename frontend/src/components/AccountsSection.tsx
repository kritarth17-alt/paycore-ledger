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
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-500/25 bg-gradient-to-r from-emerald-500/10 via-slate-900/90 to-slate-900/90 p-5 shadow-lg sm:p-6">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Total System Balance (Conservation Invariant)
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                hasNegativeBalance
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                  : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  hasNegativeBalance ? "bg-rose-400" : "bg-emerald-400"
                }`}
              />
              {hasNegativeBalance ? "Invariant Violated" : "Double-Entry Balanced"}
            </span>
          </div>
          <div className="flex flex-wrap items-baseline gap-3">
            <p className="font-mono text-3xl font-bold tracking-tight text-white tabular-nums sm:text-4xl">
              {formatInr(totalBalanceMinor)}
            </p>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {formatMinorUnits(totalBalanceMinor)} minor units (paise)
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {lastSynced && (
            <span className="font-mono text-xs text-slate-500">
              Synced {lastSynced}
            </span>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-50"
          >
            <svg
              className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" strokeLinecap="round" />
              <path d="M21 3v6h-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Refresh
          </button>
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        {accounts.map((account) => {
          const isTreasury = account.accountCode === "ACC-TREASURY";
          return (
            <div
              key={account.id}
              className={`group rounded-2xl border p-4 transition-colors ${
                isTreasury
                  ? "border-amber-500/25 bg-slate-900/90 hover:border-amber-500/45"
                  : "border-slate-800 bg-slate-900/75 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-slate-200">
                  {account.accountCode}
                </span>
                <span className="rounded-md border border-slate-700/80 bg-slate-950/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                  v{account.version}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-500">{account.ownerName}</p>
              <p className="mt-3 font-mono text-lg font-bold text-white tabular-nums">
                {formatInr(account.balanceMinor)}
              </p>
              <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                {formatMinorUnits(account.balanceMinor)} {account.currency} minor
              </p>
            </div>
          );
        })}

        {accounts.length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-6 text-center text-sm text-slate-500">
            Waiting for backend accounts endpoint at /api/v1/accounts...
          </div>
        )}
      </div>
    </section>
  );
}
