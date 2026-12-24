"use client";

import { formatInr, formatTime, shortId } from "@/lib/api";
import type { OutboxOverviewResponse, TransferSummaryResponse } from "@/lib/types";

function OutboxStatusBadge({ status }: { status: "PENDING" | "PUBLISHED" | "FAILED" }) {
  const style =
    status === "PUBLISHED"
      ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
      : status === "PENDING"
      ? "border-amber-500/35 bg-amber-500/15 text-amber-300"
      : "border-rose-500/35 bg-rose-500/15 text-rose-300";

  return (
    <span className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${style}`}>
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
    <section className="grid gap-5 lg:grid-cols-2">
      {/* Left: Recent Ledger Transfers */}
      <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-3.5">
          <div>
            <h2 className="text-sm font-bold text-white">Recent Ledger Transfers</h2>
            <p className="text-xs text-slate-500">GET /api/v1/transfers · Double-entry rows</p>
          </div>
          <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
            {transfers.length} shown
          </span>
        </div>

        <div className="mt-3 max-h-[380px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-900/95 text-[10px] uppercase tracking-wider text-slate-500">
              <tr className="border-b border-slate-800">
                <th className="py-2 pr-3 font-medium">Tx ID</th>
                <th className="py-2 pr-3 font-medium">Debit → Credit</th>
                <th className="py-2 pr-3 text-right font-medium">Amount</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 text-right font-medium">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {transfers.map((tx) => {
                const debit = tx.entries.find((e) => e.direction === "DEBIT");
                const credit = tx.entries.find((e) => e.direction === "CREDIT");
                const amountMinor = debit?.amountMinor ?? credit?.amountMinor ?? 0;

                return (
                  <tr key={tx.transactionId} className="transition hover:bg-slate-800/35">
                    <td
                      className="py-2.5 pr-3 font-mono text-[11px] text-slate-300"
                      title={tx.transactionId}
                    >
                      {shortId(tx.transactionId)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">
                      <span className="text-rose-300">{debit?.accountCode ?? "—"}</span>
                      <span className="mx-1.5 text-slate-600">→</span>
                      <span className="text-emerald-300">{credit?.accountCode ?? "—"}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-[11px] font-semibold text-white tabular-nums">
                      {formatInr(amountMinor)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                        {tx.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right font-mono text-[11px] text-slate-500 tabular-nums">
                      {formatTime(tx.createdAt)}
                    </td>
                  </tr>
                );
              })}

              {transfers.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                    No ledger transfers posted yet. Use Card A or Card B above to create one!
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Right: Transactional Outbox Relay Feed */}
      <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3.5">
          <div>
            <h2 className="text-sm font-bold text-white">Transactional Outbox Relay Feed</h2>
            <p className="text-xs text-slate-500">GET /api/v1/outbox · topic: paycore.transfers.v1</p>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tabular-nums">
            <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-amber-300">
              PENDING {outbox.counts.pending}
            </span>
            <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
              PUBLISHED {outbox.counts.published}
            </span>
            <span className="rounded-full border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 text-rose-300">
              FAILED {outbox.counts.failed}
            </span>
          </div>
        </div>

        <div className="mt-3 max-h-[380px] space-y-2 overflow-auto pr-1">
          {outbox.events.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-950/80 px-3.5 py-2.5"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold text-slate-200">
                    {ev.eventType}
                  </span>
                  <OutboxStatusBadge status={ev.status} />
                  {ev.retryCount > 0 && (
                    <span className="font-mono text-[10px] text-amber-400">
                      retries: {ev.retryCount}
                    </span>
                  )}
                </div>
                <p className="font-mono text-[10px] text-slate-500" title={ev.aggregateId}>
                  aggregate: {shortId(ev.aggregateId)}
                </p>
              </div>
              <div className="text-right font-mono text-[10px] text-slate-500 tabular-nums">
                <p>created {formatTime(ev.createdAt)}</p>
                <p className={ev.publishedAt ? "text-emerald-400/90" : "text-slate-600"}>
                  {ev.publishedAt ? `published ${formatTime(ev.publishedAt)}` : "awaiting relay…"}
                </p>
              </div>
            </div>
          ))}

          {outbox.events.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-xs text-slate-500">
              No outbox events recorded yet. Every posted transfer writes an atomic event here.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
