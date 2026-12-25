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
    <section
      aria-labelledby="accounts-heading"
      className="rounded-md border border-[#222730] bg-[#111419]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222730] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="accounts-heading" className="text-sm font-semibold tracking-tight text-white">
            Clearing Accounts Ledger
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

        <div className="flex items-center gap-3">
          {lastSynced && (
            <span className="font-mono text-xs text-gray-400 tabular-nums">
              Synced {lastSynced}
            </span>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="min-h-[34px] rounded border border-[#2e3542] bg-[#080a0c] px-3 py-1 text-xs font-medium text-gray-200 transition-colors hover:border-gray-500 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500 disabled:opacity-50"
          >
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {accounts.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-[#080a0c] text-[11px] font-medium text-gray-400">
              <tr className="border-b border-[#222730]">
                <th scope="col" className="py-2.5 pl-5 pr-4 font-medium">Account</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Owner</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Currency</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Version</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Minor Units (Paise)</th>
                <th scope="col" className="py-2.5 pl-4 pr-5 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222730]">
              {accounts.map((account) => (
                <tr key={account.id} className="transition-colors hover:bg-[#161a21]">
                  <th scope="row" className="whitespace-nowrap py-3 pl-5 pr-4 font-mono text-xs font-semibold text-white">
                    {account.accountCode}
                  </th>
                  <td className="px-4 py-3 text-gray-300">{account.ownerName}</td>
                  <td className="px-4 py-3 font-mono text-gray-400">{account.currency}</td>
                  <td className="px-4 py-3 text-right font-mono text-gray-400 tabular-nums">
                    v{account.version}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-gray-300 tabular-nums">
                    {formatMinorUnits(account.balanceMinor)}
                  </td>
                  <td className="whitespace-nowrap py-3 pl-4 pr-5 text-right font-mono text-sm font-semibold text-white tabular-nums">
                    {formatInr(account.balanceMinor)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#2e3542] bg-[#080a0c]">
                <th scope="row" colSpan={4} className="py-3 pl-5 pr-4 text-left text-xs font-semibold text-gray-300">
                  Total System Balance (Conservation Invariant)
                </th>
                <td className="px-4 py-3 text-right font-mono text-xs font-medium text-emerald-300 tabular-nums">
                  {formatMinorUnits(totalBalanceMinor)}
                </td>
                <td className="whitespace-nowrap py-3 pl-4 pr-5 text-right font-mono text-base font-bold text-emerald-300 tabular-nums">
                  {formatInr(totalBalanceMinor)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div className="p-6 text-center text-xs text-gray-400">
          No accounts loaded yet. Verify the backend is running on port 8080, then click Refresh.
        </div>
      )}
    </section>
  );
}
