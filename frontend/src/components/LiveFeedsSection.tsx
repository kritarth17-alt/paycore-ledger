"use client";

import { formatInr, formatTime, shortId } from "@/lib/api";
import type { OutboxOverviewResponse, TransferSummaryResponse } from "@/lib/types";

function OutboxStatusBadge({ status }: { status: "PENDING" | "PUBLISHED" | "FAILED" }) {
  const style =
    status === "PUBLISHED"
      ? "border-emerald-500/35 bg-emerald-950/50 text-emerald-300"
      : status === "PENDING"
      ? "border-amber-500/35 bg-amber-950/50 text-amber-300"
      : "border-rose-500/35 bg-rose-950/50 text-rose-300";

  return (
    <span className={`inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${style}`}>
      {status}
    </span>
  );
}

interface LiveFeedsSectionProps {
  transfers: TransferSummaryResponse[];
  outbox: OutboxOverviewResponse;
}

export function LiveFeedsSection({ transfers, outbox }: LiveFeedsSectionProps) {
  return (
    <section aria-label="Ledger and outbox activity" className="grid gap-5 lg:grid-cols-2">
      {/* Left: Recent Ledger Transfers */}
      <div className="flex flex-col rounded-lg border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-white">Recent Ledger Transfers</h2>
            <p className="text-xs text-zinc-400">GET /api/v1/transfers</p>
          </div>
          <span className="font-mono text-xs text-zinc-400 tabular-nums">
            {transfers.length} shown
          </span>
        </div>

        <div className="mt-3 max-h-[380px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-zinc-950 text-[11px] font-medium text-zinc-400">
              <tr className="border-b border-zinc-800">
                <th className="py-2 pr-3 font-medium">Tx ID</th>
                <th className="py-2 pr-3 font-medium">Debit to Credit</th>
                <th className="py-2 pr-3 text-right font-medium">Amount</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 text-right font-medium">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {transfers.map((tx) => {
                const debit = tx.entries.find((e) => e.direction === "DEBIT");
                const credit = tx.entries.find((e) => e.direction === "CREDIT");
                const amountMinor = debit?.amountMinor ?? credit?.amountMinor ?? 0;

                return (
                  <tr key={tx.transactionId} className="hover:bg-zinc-900/80">
                    <td
                      className="py-2.5 pr-3 font-mono text-[11px] text-zinc-300"
                      title={tx.transactionId}
                    >
                      {shortId(tx.transactionId)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">
                      <span className="text-rose-300">{debit?.accountCode ?? "N/A"}</span>
                      <span className="mx-1.5 text-zinc-500">→</span>
                      <span className="text-emerald-300">{credit?.accountCode ?? "N/A"}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[11px] font-semibold text-white tabular-nums">
                      {formatInr(amountMinor)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="inline-flex rounded border border-emerald-500/30 bg-emerald-950/50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                        {tx.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right font-mono text-[11px] text-zinc-400 tabular-nums">
                      {formatTime(tx.createdAt)}
                    </td>
                  </tr>
                );
              })}

              {transfers.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-zinc-400">
                    No transfers posted yet. Submit a transfer above to populate the ledger.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Right: Transactional Outbox Relay Feed */}
      <div className="flex flex-col rounded-lg border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-white">Transactional Outbox Feed</h2>
            <p className="text-xs text-zinc-400">GET /api/v1/outbox (topic: paycore.transfers.v1)</p>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-medium tabular-nums">
            <span className="rounded border border-amber-500/35 bg-amber-950/40 px-2 py-0.5 text-amber-300">
              PENDING {outbox.counts.pending}
            </span>
            <span className="rounded border border-emerald-500/35 bg-emerald-950/40 px-2 py-0.5 text-emerald-300">
              PUBLISHED {outbox.counts.published}
            </span>
            <span className="rounded border border-rose-500/35 bg-rose-950/40 px-2 py-0.5 text-rose-300">
              FAILED {outbox.counts.failed}
            </span>
          </div>
        </div>

        <div className="mt-3 max-h-[380px] divide-y divide-zinc-800/80 overflow-auto">
          {outbox.events.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold text-zinc-200">
                    {ev.eventType}
                  </span>
                  <OutboxStatusBadge status={ev.status} />
                  {ev.retryCount > 0 && (
                    <span className="font-mono text-[10px] text-amber-300">
                      retries: {ev.retryCount}
                    </span>
                  )}
                </div>
                <p className="font-mono text-[11px] text-zinc-400" title={ev.aggregateId}>
                  aggregate: {shortId(ev.aggregateId)}
                </p>
              </div>
              <div className="text-right font-mono text-[11px] text-zinc-400 tabular-nums">
                <p>created {formatTime(ev.createdAt)}</p>
                <p className={ev.publishedAt ? "text-emerald-300" : "text-zinc-400"}>
                  {ev.publishedAt ? `published ${formatTime(ev.publishedAt)}` : "awaiting relay"}
                </p>
              </div>
            </div>
          ))}

          {outbox.events.length === 0 && (
            <div className="py-10 text-center text-xs text-zinc-400">
              No outbox events yet. Each posted transfer writes an outbox record atomically.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
