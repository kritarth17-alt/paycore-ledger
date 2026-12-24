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
    return "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
  }
  if (status === 409 || status === 429) {
    return "border-amber-500/40 bg-amber-500/15 text-amber-300";
  }
  return "border-rose-500/40 bg-rose-500/15 text-rose-300";
}

export function TransferTesterCard({ accounts, onTransferComplete }: TransferTesterCardProps) {
  const [fromAccountId, setFromAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [amountRupees, setAmountRupees] = useState("25.00");
  const [description, setDescription] = useState("Viva live transfer demo");
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey("viva"));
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
      setClientError(err instanceof Error ? err.message : "Network error calling /api/v1/transfers");
    } finally {
      setBusyAction(null);
    }
  }

  function handleSend() {
    if (!fromAccountId || !toAccountId) {
      setClientError("Please select both source and destination accounts.");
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
      setClientError("Send an initial transfer first before replaying.");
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
      setClientError("Send an initial transfer first before tampering payload.");
      return;
    }
    const tampered: TransferRequest = {
      ...basePayload,
      amountMinor: basePayload.amountMinor + 100,
    };
    void executeRequest("Tamper Payload (+₹1.00)", key, tampered, false);
  }

  return (
    <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-xl sm:p-6">
      <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-emerald-400">
            Card A · Idempotency Lab
          </span>
          <h2 className="mt-0.5 text-base font-bold text-white">
            Single Transfer &amp; Idempotency Tester
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setIdempotencyKey(generateIdempotencyKey("viva"))}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-300"
        >
          Generate New Key
        </button>
      </div>

      <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-400">From Account</span>
          <select
            value={fromAccountId}
            onChange={(e) => setFromAccountId(e.target.value)}
            className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-500/60"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.accountCode} ({acc.ownerName})
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-400">To Account</span>
          <select
            value={toAccountId}
            onChange={(e) => setToAccountId(e.target.value)}
            className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-500/60"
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
            <span className="text-xs font-medium text-slate-400">Amount (₹ INR)</span>
            <span className="font-mono text-[10px] text-slate-500 tabular-nums">
              {formatMinorUnits(amountMinor)} paise
            </span>
          </div>
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={amountRupees}
            onChange={(e) => setAmountRupees(e.target.value)}
            className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 font-mono text-xs text-white tabular-nums outline-none focus:border-emerald-500/60"
          />
        </label>

        <label className="space-y-1">
          <span className="text-xs font-medium text-slate-400">Description</span>
          <input
            type="text"
            maxLength={255}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/60"
          />
        </label>

        <label className="space-y-1 sm:col-span-2">
          <span className="text-xs font-medium text-slate-400">Idempotency-Key Header</span>
          <input
            type="text"
            maxLength={128}
            value={idempotencyKey}
            onChange={(e) => setIdempotencyKey(e.target.value)}
            className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 font-mono text-xs text-emerald-300 outline-none focus:border-emerald-500/60"
          />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={handleSend}
          disabled={busyAction !== null || accounts.length < 2}
          className="flex-1 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          {busyAction === "Send Transfer" ? "Sending..." : "Send Transfer"}
        </button>
        <button
          type="button"
          onClick={handleReplaySameKey}
          disabled={busyAction !== null || accounts.length < 2}
          className="flex-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-50"
        >
          {busyAction === "Replay Same Key" ? "Replaying..." : "Replay Same Key"}
        </button>
        <button
          type="button"
          onClick={handleTamperPayload}
          disabled={busyAction !== null || accounts.length < 2}
          className="flex-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
        >
          {busyAction === "Tamper Payload (+₹1.00)" ? "Testing..." : "Tamper Payload (Same Key)"}
        </button>
      </div>

      {clientError && (
        <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {clientError}
        </div>
      )}

      <div className="mt-4 flex-1 rounded-xl border border-slate-800 bg-slate-950/90 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-slate-400">
              {lastResult ? lastResult.actionLabel : "Last API Response"}
            </span>
            {lastResult && (
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${statusBadgeStyle(
                  lastResult.status
                )}`}
              >
                HTTP {lastResult.status}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] text-slate-400 tabular-nums">
            {lastResult?.rateLimitRemaining !== null && lastResult?.rateLimitRemaining !== undefined && (
              <span>Quota left: {lastResult.rateLimitRemaining}</span>
            )}
            {lastResult && <span>{lastResult.latencyMs} ms</span>}
          </div>
        </div>

        <pre className="mt-2.5 max-h-48 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-slate-300">
          {lastResult
            ? JSON.stringify(lastResult.body, null, 2)
            : "// Execute a transfer, replay the key, or tamper the payload to inspect the live response."}
        </pre>
      </div>
    </div>
  );
}
