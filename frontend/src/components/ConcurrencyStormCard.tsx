"use client";

import { useState } from "react";
import { fetchAccounts, formatInr, formatMinorUnits, generateIdempotencyKey, postTransfer } from "@/lib/api";
import type { AccountResponse, StormResultSummary, TransferRequest } from "@/lib/types";

interface ConcurrencyStormCardProps {
  accounts: AccountResponse[];
  onStormComplete: () => Promise<void>;
}

const STORM_COUNT = 50;

function StatTile({ label, value, tone }: { label: string; value: string | number; tone: string }) {
  return (
    <div className="rounded-xl border border-slate-800/90 bg-slate-950/90 p-3">
      <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`mt-1 font-mono text-lg font-bold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

export function ConcurrencyStormCard({ accounts, onStormComplete }: ConcurrencyStormCardProps) {
  const [runningMode, setRunningMode] = useState<"random" | "duplicate" | null>(null);
  const [summary, setSummary] = useState<StormResultSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runStorm(mode: "random" | "duplicate") {
    if (accounts.length < 2) {
      setError("At least 2 accounts are required to run a storm.");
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
          description: `Storm random #${idx + 1}`,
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
    <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-xl sm:p-6">
      <div className="border-b border-slate-800/80 pb-4">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-amber-400">
          Card B · Stress &amp; Race Condition Proof
        </span>
        <h2 className="mt-0.5 text-base font-bold text-white">
          Live Concurrency Storm Simulator
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Fires 50 parallel HTTP requests directly from your browser via{" "}
          <code className="rounded bg-slate-950 px-1 py-0.5 font-mono text-[11px] text-slate-300">
            Promise.allSettled
          </code>{" "}
          and checks total system balance conservation.
        </p>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => void runStorm("random")}
          disabled={runningMode !== null || accounts.length < 2}
          className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-left transition hover:bg-emerald-500/25 disabled:opacity-50"
        >
          <p className="text-xs font-bold text-emerald-300">
            {runningMode === "random" ? "Firing 50 Transfers..." : "Fire 50 Concurrent Transfers"}
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-200/70">
            Random accounts · unique keys · ascending UUID locks
          </p>
        </button>

        <button
          type="button"
          onClick={() => void runStorm("duplicate")}
          disabled={runningMode !== null || accounts.length < 2}
          className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-left transition hover:bg-amber-500/25 disabled:opacity-50"
        >
          <p className="text-xs font-bold text-amber-300">
            {runningMode === "duplicate" ? "Firing 50 Retries..." : "Fire 50 Duplicate Retries (Same Key)"}
          </p>
          <p className="mt-0.5 text-[11px] text-amber-200/70">
            50x identical key · proves zero double-spend race
          </p>
        </button>
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {summary ? (
        <div className="mt-4 flex-1 space-y-3">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <StatTile label="Total Fired" value={summary.totalFired} tone="text-white" />
            <StatTile label="200 OK" value={summary.ok200} tone="text-emerald-400" />
            <StatTile label="409 Conflict" value={summary.conflict409} tone="text-amber-300" />
            <StatTile label="422 Rejected" value={summary.unprocessable422} tone="text-slate-300" />
            <StatTile label="429 Rate Ltd" value={summary.rateLimited429} tone="text-amber-400" />
            <StatTile
              label="500 Errors"
              value={summary.serverErrors500}
              tone={summary.serverErrors500 === 0 ? "text-emerald-400" : "text-rose-400"}
            />
          </div>

          <div
            className={`rounded-xl border p-3.5 ${
              summary.conserved
                ? "border-emerald-500/35 bg-emerald-500/10"
                : "border-rose-500/40 bg-rose-500/10"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`text-xs font-bold ${
                  summary.conserved ? "text-emerald-300" : "text-rose-300"
                }`}
              >
                {summary.conserved ? "Total Balance Conserved ✓" : "Balance Mismatch Detected!"}
              </span>
              <span className="font-mono text-xs text-slate-300 tabular-nums">
                Elapsed: {summary.elapsedMs} ms
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-400 tabular-nums">
              <span>
                Before: {formatInr(summary.balanceBeforeMinor)} ({formatMinorUnits(summary.balanceBeforeMinor)})
              </span>
              <span>
                After: {formatInr(summary.balanceAfterMinor)} ({formatMinorUnits(summary.balanceAfterMinor)})
              </span>
            </div>
            {summary.mode === "duplicate" && (
              <p className="mt-1.5 font-mono text-[11px] text-emerald-300/90">
                Unique transactionId count: {summary.uniqueTxIds}{" "}
                {summary.uniqueTxIds === 1 ? "(strictly single debit ✓)" : ""}
                {summary.otherErrors > 0 ? ` · Network/other errors: ${summary.otherErrors}` : ""}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-8 text-center text-xs text-slate-500">
          Launch either storm above to inspect live lock contention, HTTP status distribution, and balance conservation.
        </div>
      )}
    </div>
  );
}
