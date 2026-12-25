"use client";

import { useMemo, useState } from "react";
import { formatInr, formatTime, shortId } from "@/lib/api";
import type { OutboxOverviewResponse, TransferSummaryResponse } from "@/lib/types";

type OutboxFilter = "ALL" | "PENDING" | "PUBLISHED" | "FAILED";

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
  const [outboxFilter, setOutboxFilter] = useState<OutboxFilter>("ALL");

  const filteredOutbox = useMemo(() => {
    if (outboxFilter === "ALL") return outbox.events;
    return outbox.events.filter((ev) => ev.status === outboxFilter);
  }, [outbox.events, outboxFilter]);

  return (
    <section aria-label="Ledger and outbox activity" className="grid gap-5 lg:grid-cols-2">
      {/* Left: Recent Ledger Transfers */}
      <div className="flex flex-col rounded-md border border-[#222730] bg-[#111419]">
        <div className="flex items-center justify-between border-b border-[#222730] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-white">Recent Ledger Transfers</h2>
            <p className="text-xs text-gray-400">GET /api/v1/transfers</p>
          </div>
          <span className="font-mono text-xs text-gray-400 tabular-nums">
            {transfers.length} shown
          </span>
        </div>

        <div className="max-h-[380px] overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-[#080a0c] text-[11px] font-medium text-gray-400">
              <tr className="border-b border-[#222730]">
                <th scope="col" className="py-2.5 pl-5 pr-3 font-medium">Tx ID</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Debit to Credit</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Amount</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                <th scope="col" className="py-2.5 pl-3 pr-5 text-right font-medium">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222730]">
              {transfers.map((tx) => {
                const debit = tx.entries.find((e) => e.direction === "DEBIT");
                const credit = tx.entries.find((e) => e.direction === "CREDIT");
                const amountMinor = debit?.amountMinor ?? credit?.amountMinor ?? 0;

                return (
                  <tr key={tx.transactionId} className="hover:bg-[#161a21]">
                    <td
                      className="py-2.5 pl-5 pr-3 font-mono text-[11px] text-gray-300"
                      title={tx.transactionId}
                    >
                      {shortId(tx.transactionId)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">
                      <span className="text-rose-300">{debit?.accountCode ?? "N/A"}</span>
                      <span className="mx-1.5 text-gray-500">→</span>
                      <span className="text-emerald-300">{credit?.accountCode ?? "N/A"}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[11px] font-semibold text-white tabular-nums">
                      {formatInr(amountMinor)}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex rounded border border-emerald-500/30 bg-emerald-950/50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                        {tx.status}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right font-mono text-[11px] text-gray-400 tabular-nums">
                      {formatTime(tx.createdAt)}
                    </td>
                  </tr>
                );
              })}

              {transfers.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-gray-400">
                    No transfers posted yet. Submit a transfer above to populate the ledger.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Right: Transactional Outbox Relay Feed */}
      <div className="flex flex-col rounded-md border border-[#222730] bg-[#111419]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222730] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-white">Transactional Outbox Feed</h2>
            <p className="text-xs text-gray-400">GET /api/v1/outbox (paycore.transfers.v1)</p>
          </div>
          <div role="group" aria-label="Filter outbox events by status" className="flex flex-wrap items-center gap-1 font-mono text-[11px] tabular-nums">
            <button
              type="button"
              onClick={() => setOutboxFilter("ALL")}
              className={`rounded border px-2 py-0.5 transition-colors ${
                outboxFilter === "ALL"
                  ? "border-gray-500 bg-[#1a1f27] text-white"
                  : "border-[#222730] bg-[#080a0c] text-gray-400 hover:text-gray-200"
              }`}
            >
              ALL
            </button>
            <button
              type="button"
              onClick={() => setOutboxFilter("PENDING")}
              className={`rounded border px-2 py-0.5 transition-colors ${
                outboxFilter === "PENDING"
                  ? "border-amber-500/60 bg-amber-950/60 text-amber-200"
                  : "border-[#222730] bg-[#080a0c] text-amber-300/80 hover:text-amber-200"
              }`}
            >
              PENDING {outbox.counts.pending}
            </button>
            <button
              type="button"
              onClick={() => setOutboxFilter("PUBLISHED")}
              className={`rounded border px-2 py-0.5 transition-colors ${
                outboxFilter === "PUBLISHED"
                  ? "border-emerald-500/60 bg-emerald-950/60 text-emerald-200"
                  : "border-[#222730] bg-[#080a0c] text-emerald-300/80 hover:text-emerald-200"
              }`}
            >
              PUBLISHED {outbox.counts.published}
            </button>
            <button
              type="button"
              onClick={() => setOutboxFilter("FAILED")}
              className={`rounded border px-2 py-0.5 transition-colors ${
                outboxFilter === "FAILED"
                  ? "border-rose-500/60 bg-rose-950/60 text-rose-200"
                  : "border-[#222730] bg-[#080a0c] text-rose-300/80 hover:text-rose-200"
              }`}
            >
              FAILED {outbox.counts.failed}
            </button>
          </div>
        </div>

        <div className="max-h-[380px] divide-y divide-[#222730] overflow-auto px-5">
          {filteredOutbox.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold text-gray-200">
                    {ev.eventType}
                  </span>
                  <OutboxStatusBadge status={ev.status} />
                  {ev.retryCount > 0 && (
                    <span className="font-mono text-[10px] text-amber-300">
                      retries: {ev.retryCount}
                    </span>
                  )}
                </div>
                <p className="font-mono text-[11px] text-gray-400" title={ev.aggregateId}>
                  aggregate: {shortId(ev.aggregateId)}
                </p>
              </div>
              <div className="text-right font-mono text-[11px] text-gray-400 tabular-nums">
                <p>created {formatTime(ev.createdAt)}</p>
                <p className={ev.publishedAt ? "text-emerald-300" : "text-gray-400"}>
                  {ev.publishedAt ? `published ${formatTime(ev.publishedAt)}` : "awaiting relay"}
                </p>
              </div>
            </div>
          ))}

          {filteredOutbox.length === 0 && (
            <div className="py-10 text-center text-xs text-gray-400">
              {outbox.events.length === 0
                ? "No outbox events yet. Each posted transfer writes an outbox record atomically."
                : `No ${outboxFilter.toLowerCase()} outbox events in the latest 50 records.`}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
