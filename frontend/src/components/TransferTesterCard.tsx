"use client";

import { useEffect, useState } from "react";
import { formatMinorUnits, generateIdempotencyKey, postTransfer } from "@/lib/api";
import type { AccountResponse, TransferCallResult, TransferRequest } from "@/lib/types";

interface TransferTesterCardProps {
  accounts: AccountResponse[];
  onTransferComplete: () => Promise<void>;
}

function statusBadgeStyle(status: number): string {
  if (status >= 200 && status < 300) {
    return "border-emerald-500/40 bg-emerald-950/50 text-emerald-300";
  }
  if (status === 409 || status === 429) {
    return "border-amber-500/40 bg-amber-950/50 text-amber-300";
  }
  return "border-rose-500/40 bg-rose-950/50 text-rose-300";
}

export function TransferTesterCard({ accounts, onTransferComplete }: TransferTesterCardProps) {
  const [fromAccountId, setFromAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [amountRupees, setAmountRupees] = useState("25.00");
  const [description, setDescription] = useState("Manual ledger transfer");
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey("tx"));
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<TransferCallResult | null>(null);
  const [lastSentPayload, setLastSentPayload] = useState<TransferRequest | null>(null);
  const [lastSentKey, setLastSentKey] = useState<string | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);

  useEffect(() => {
    if (accounts.length >= 2 && !fromAccountId && !toAccountId) {
      const alice = accounts.find((a) => a.accountCode === "ACC-ALICE") ?? accounts[0];
      const bob = accounts.find((a) => a.accountCode === "ACC-BOB") ?? accounts[1];
      setFromAccountId(alice.id);
      setToAccountId(bob.id);
    }
  }, [accounts, fromAccountId, toAccountId]);

  const parsedRupees = Number.parseFloat(amountRupees);
  const amountMinor = Number.isFinite(parsedRupees) && parsedRupees > 0 ? Math.round(parsedRupees * 100) : 0;

  async function executeRequest(
    actionLabel: string,
    keyToUse: string,
    payload: TransferRequest,
    rememberPayload: boolean
  ) {
    setClientError(null);
    setBusyAction(actionLabel);
    try {
      const result = await postTransfer(keyToUse, payload, actionLabel);
      setLastResult(result);
      if (rememberPayload) {
        setLastSentPayload(payload);
        setLastSentKey(keyToUse);
      }
      await onTransferComplete();
    } catch (err) {
      setClientError(err instanceof Error ? err.message : "Failed to reach /api/v1/transfers");
    } finally {
      setBusyAction(null);
    }
  }

  function handleSend() {
    if (!fromAccountId || !toAccountId) {
      setClientError("Select both source and destination accounts.");
      return;
    }
    if (amountMinor <= 0) {
      setClientError("Amount must be greater than ₹0.00.");
      return;
    }
    const key = idempotencyKey.trim();
    if (!key) {
      setClientError("Idempotency-Key cannot be blank.");
      return;
    }

    const payload: TransferRequest = {
      fromAccountId,
      toAccountId,
      amountMinor,
      currency: "INR",
      description: description.trim() || undefined,
    };
    void executeRequest("Send Transfer", key, payload, true);
  }

  function handleReplaySameKey() {
    const key = lastSentKey ?? idempotencyKey.trim();
    const payload = lastSentPayload ?? {
      fromAccountId,
      toAccountId,
      amountMinor,
      currency: "INR",
      description: description.trim() || undefined,
    };
    if (!key || !payload.fromAccountId || !payload.toAccountId || payload.amountMinor <= 0) {
      setClientError("Send an initial transfer before replaying.");
      return;
    }
    void executeRequest("Replay Same Key", key, payload, false);
  }

  function handleTamperPayload() {
    const key = lastSentKey ?? idempotencyKey.trim();
    const basePayload = lastSentPayload ?? {
      fromAccountId,
      toAccountId,
      amountMinor,
      currency: "INR",
      description: description.trim() || undefined,
    };
    if (!key || !basePayload.fromAccountId || !basePayload.toAccountId || basePayload.amountMinor <= 0) {
      setClientError("Send an initial transfer before tampering the payload.");
      return;
    }
    const tampered: TransferRequest = {
      ...basePayload,
      amountMinor: basePayload.amountMinor + 100,
    };
    void executeRequest("Tamper Payload (+₹1.00)", key, tampered, false);
  }

  return (
    <div className="flex flex-col rounded-md border border-[#222730] bg-[#111419] p-5">
      <div className="flex items-center justify-between gap-3 border-b border-[#222730] pb-3.5">
        <h2 className="text-sm font-semibold tracking-tight text-white">
          Transfer &amp; Idempotency
        </h2>
        <button
          type="button"
          onClick={() => setIdempotencyKey(generateIdempotencyKey("tx"))}
          className="min-h-[32px] rounded border border-[#2e3542] bg-[#080a0c] px-2.5 py-1 text-xs font-medium text-gray-200 transition-colors hover:border-gray-500 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500"
        >
          New Key
        </button>
      </div>

      <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-xs font-medium text-zinc-300">From Account</span>
          <select
            value={fromAccountId}
            onChange={(e) => setFromAccountId(e.target.value)}
            className="min-h-[38px] w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.accountCode} ({acc.ownerName})
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-xs font-medium text-zinc-300">To Account</span>
          <select
            value={toAccountId}
            onChange={(e) => setToAccountId(e.target.value)}
            className="min-h-[38px] w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.accountCode} ({acc.ownerName})
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-300">Amount (INR)</span>
            <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
              {formatMinorUnits(amountMinor)} paise
            </span>
          </div>
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={amountRupees}
            onChange={(e) => setAmountRupees(e.target.value)}
            className="min-h-[38px] w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-white tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500"
          />
        </label>

        <label className="space-y-1">
          <span className="text-xs font-medium text-zinc-300">Description</span>
          <input
            type="text"
            maxLength={255}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="min-h-[38px] w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500"
          />
        </label>

        <label className="space-y-1 sm:col-span-2">
          <span className="text-xs font-medium text-zinc-300">Idempotency-Key Header</span>
          <input
            type="text"
            maxLength={128}
            value={idempotencyKey}
            onChange={(e) => setIdempotencyKey(e.target.value)}
            className="min-h-[38px] w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500"
          />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={handleSend}
          disabled={busyAction !== null || accounts.length < 2}
          className="min-h-[40px] flex-1 rounded bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:opacity-50"
        >
          {busyAction === "Send Transfer" ? "Sending..." : "Send Transfer"}
        </button>
        <button
          type="button"
          onClick={handleReplaySameKey}
          disabled={busyAction !== null || accounts.length < 2}
          className="min-h-[40px] flex-1 rounded border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-500 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500 disabled:opacity-50"
        >
          {busyAction === "Replay Same Key" ? "Replaying..." : "Replay Same Key"}
        </button>
        <button
          type="button"
          onClick={handleTamperPayload}
          disabled={busyAction !== null || accounts.length < 2}
          className="min-h-[40px] flex-1 rounded border border-rose-500/40 bg-rose-950/30 px-3.5 py-2 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-950/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400 disabled:opacity-50"
        >
          {busyAction === "Tamper Payload (+₹1.00)" ? "Testing..." : "Tamper Payload (Same Key)"}
        </button>
      </div>

      {clientError && (
        <p role="alert" className="mt-3 rounded border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
          {clientError}
        </p>
      )}

      <div className="mt-4 flex-1 rounded border border-zinc-800 bg-zinc-950 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-zinc-300">
              {lastResult ? lastResult.actionLabel : "Response"}
            </span>
            {lastResult && (
              <span
                className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${statusBadgeStyle(
                  lastResult.status
                )}`}
              >
                HTTP {lastResult.status}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] text-zinc-400 tabular-nums">
            {lastResult?.rateLimitRemaining !== null && lastResult?.rateLimitRemaining !== undefined && (
              <span>Quota left: {lastResult.rateLimitRemaining}</span>
            )}
            {lastResult && <span>{lastResult.latencyMs} ms</span>}
          </div>
        </div>

        <pre className="mt-2.5 max-h-48 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-zinc-300">
          {lastResult
            ? JSON.stringify(lastResult.body, null, 2)
            : "No request sent yet."}
        </pre>
      </div>
    </div>
  );
}
