"use client";

import { useState } from "react";
import { fetchAccounts, formatInr, formatMinorUnits, generateIdempotencyKey, postTransfer } from "@/lib/api";
import type { AccountResponse, StormResultSummary, TransferRequest } from "@/lib/types";

interface ConcurrencyStormCardProps {
  accounts: AccountResponse[];
  onStormComplete: () => Promise<void>;
}

const STORM_COUNT = 50;

export function ConcurrencyStormCard({ accounts, onStormComplete }: ConcurrencyStormCardProps) {
  const [runningMode, setRunningMode] = useState<"random" | "duplicate" | null>(null);
  const [summary, setSummary] = useState<StormResultSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runStorm(mode: "random" | "duplicate") {
    if (accounts.length < 2) {
      setError("At least 2 accounts are required to run a concurrency test.");
      return;
    }

    setError(null);
    setRunningMode(mode);

    try {
      const beforeAccounts = await fetchAccounts();
      const balanceBeforeMinor = beforeAccounts.reduce((acc, a) => acc + a.balanceMinor, 0);

      const sharedKey = mode === "duplicate" ? generateIdempotencyKey("storm-dup") : undefined;
      const alice = beforeAccounts.find((a) => a.accountCode === "ACC-ALICE") ?? beforeAccounts[0];
      const bob = beforeAccounts.find((a) => a.accountCode === "ACC-BOB") ?? beforeAccounts[1];

      const started = performance.now();
      const requests = Array.from({ length: STORM_COUNT }, (_, idx) => {
        if (mode === "duplicate" && sharedKey) {
          const payload: TransferRequest = {
            fromAccountId: alice.id,
            toAccountId: bob.id,
            amountMinor: 500,
            currency: "INR",
            description: "50x duplicate retry storm",
          };
          return postTransfer(sharedKey, payload, "Duplicate Storm");
        }

        const fromIdx = Math.floor(Math.random() * beforeAccounts.length);
        let toIdx = Math.floor(Math.random() * (beforeAccounts.length - 1));
        if (toIdx >= fromIdx) {
          toIdx += 1;
        }
        const amountMinor = 100 + Math.floor(Math.random() * 901);
        const key = generateIdempotencyKey(`storm-${idx}`);
        const payload: TransferRequest = {
          fromAccountId: beforeAccounts[fromIdx].id,
          toAccountId: beforeAccounts[toIdx].id,
          amountMinor,
          currency: "INR",
          description: `Concurrent transfer #${idx + 1}`,
        };
        return postTransfer(key, payload, "Random Storm");
      });

      const settled = await Promise.allSettled(requests);
      const elapsedMs = Math.round(performance.now() - started);

      let ok200 = 0;
      let conflict409 = 0;
      let unprocessable422 = 0;
      let rateLimited429 = 0;
      let serverErrors500 = 0;
      let otherErrors = 0;
      const txIds = new Set<string>();

      for (const item of settled) {
        if (item.status === "rejected") {
          otherErrors += 1;
          continue;
        }
        const { status, body } = item.value;
        if (status === 200) {
          ok200 += 1;
          if (body && typeof body === "object" && "transactionId" in body) {
            txIds.add(String((body as { transactionId: unknown }).transactionId));
          }
        } else if (status === 409) {
          conflict409 += 1;
        } else if (status === 422) {
          unprocessable422 += 1;
        } else if (status === 429) {
          rateLimited429 += 1;
        } else if (status >= 500) {
          serverErrors500 += 1;
        } else {
          otherErrors += 1;
        }
      }

      const afterAccounts = await fetchAccounts();
      const balanceAfterMinor = afterAccounts.reduce((acc, a) => acc + a.balanceMinor, 0);

      setSummary({
        mode,
        totalFired: STORM_COUNT,
        ok200,
        conflict409,
        unprocessable422,
        rateLimited429,
        serverErrors500,
        otherErrors,
        elapsedMs,
        balanceBeforeMinor,
        balanceAfterMinor,
        conserved: balanceBeforeMinor === balanceAfterMinor,
        uniqueTxIds: txIds.size,
        sharedKey,
      });

      await onStormComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Storm simulation failed");
    } finally {
      setRunningMode(null);
    }
  }

  return (
    <div className="flex flex-col rounded-md border border-[#222730] bg-[#111419] p-5">
      <div className="border-b border-[#222730] pb-3.5">
        <h2 className="text-sm font-semibold tracking-tight text-white">
          Concurrency Storm
        </h2>
        <p className="mt-1 text-xs text-gray-400">
          Sends 50 parallel requests via <code className="font-mono text-gray-200">Promise.allSettled</code> and checks total balance conservation.
        </p>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => void runStorm("random")}
          disabled={runningMode !== null || accounts.length < 2}
          className="min-h-[56px] rounded border border-zinc-700 bg-zinc-950 px-4 py-3 text-left transition-colors hover:border-emerald-500/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500 disabled:opacity-50"
        >
          <p className="text-xs font-semibold text-white">
            {runningMode === "random" ? "Sending 50 transfers..." : "Fire 50 Concurrent Transfers"}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-400">
            Random accounts, unique keys
          </p>
        </button>

        <button
          type="button"
          onClick={() => void runStorm("duplicate")}
          disabled={runningMode !== null || accounts.length < 2}
          className="min-h-[56px] rounded border border-zinc-700 bg-zinc-950 px-4 py-3 text-left transition-colors hover:border-amber-500/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500 disabled:opacity-50"
        >
          <p className="text-xs font-semibold text-white">
            {runningMode === "duplicate" ? "Sending 50 retries..." : "Fire 50 Duplicate Retries (Same Key)"}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-400">
            Identical key, single-debit check
          </p>
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
          {error}
        </p>
      )}

      {summary ? (
        <div className="mt-4 flex-1 space-y-3">
          <div className="grid grid-cols-3 divide-x divide-y divide-zinc-800 rounded border border-zinc-800 bg-zinc-950 sm:grid-cols-6 sm:divide-y-0">
            <div className="p-3">
              <p className="text-[11px] text-zinc-400">Fired</p>
              <p className="mt-1 font-mono text-base font-semibold text-white tabular-nums">{summary.totalFired}</p>
            </div>
            <div className="p-3">
              <p className="text-[11px] text-zinc-400">200 OK</p>
              <p className="mt-1 font-mono text-base font-semibold text-emerald-300 tabular-nums">{summary.ok200}</p>
            </div>
            <div className="p-3">
              <p className="text-[11px] text-zinc-400">409</p>
              <p className="mt-1 font-mono text-base font-semibold text-amber-300 tabular-nums">{summary.conflict409}</p>
            </div>
            <div className="p-3">
              <p className="text-[11px] text-zinc-400">422</p>
              <p className="mt-1 font-mono text-base font-semibold text-zinc-300 tabular-nums">{summary.unprocessable422}</p>
            </div>
            <div className="p-3">
              <p className="text-[11px] text-zinc-400">429</p>
              <p className="mt-1 font-mono text-base font-semibold text-amber-300 tabular-nums">{summary.rateLimited429}</p>
            </div>
            <div className="p-3">
              <p className="text-[11px] text-zinc-400">500</p>
              <p className={`mt-1 font-mono text-base font-semibold tabular-nums ${summary.serverErrors500 === 0 ? "text-emerald-300" : "text-rose-300"}`}>
                {summary.serverErrors500}
              </p>
            </div>
          </div>

          <div
            className={`rounded border p-3.5 ${
              summary.conserved
                ? "border-emerald-500/35 bg-emerald-950/30"
                : "border-rose-500/40 bg-rose-950/30"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`text-xs font-semibold ${summary.conserved ? "text-emerald-300" : "text-rose-300"}`}>
                {summary.conserved ? "Total Balance Conserved" : "Balance Mismatch"}
              </span>
              <span className="font-mono text-xs text-zinc-300 tabular-nums">
                {summary.elapsedMs} ms
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-zinc-300 tabular-nums">
              <span>Before: {formatInr(summary.balanceBeforeMinor)} ({formatMinorUnits(summary.balanceBeforeMinor)})</span>
              <span>After: {formatInr(summary.balanceAfterMinor)} ({formatMinorUnits(summary.balanceAfterMinor)})</span>
            </div>
            {summary.mode === "duplicate" && (
              <p className="mt-1.5 font-mono text-[11px] text-zinc-300">
                Unique transactionId count: {summary.uniqueTxIds}
                {summary.otherErrors > 0 ? `, other errors: ${summary.otherErrors}` : ""}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-1 items-center justify-center rounded border border-dashed border-zinc-800 bg-zinc-950/60 p-8 text-center text-xs text-zinc-400">
          Run either concurrency test above to view status counts and balance conservation.
        </div>
      )}
    </div>
  );
}
