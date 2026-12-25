import type {
  AccountResponse,
  HealthResponse,
  OutboxOverviewResponse,
  TransferCallResult,
  TransferRequest,
  TransferSummaryResponse,
} from "./types";

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";
export const REDPANDA_CONSOLE_URL = "http://localhost:8081";
export const GRAFANA_URL = "http://localhost:3001";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const intFormatter = new Intl.NumberFormat("en-IN");

export function formatInr(amountMinor: number): string {
  return inrFormatter.format(amountMinor / 100);
}

export function formatMinorUnits(amountMinor: number): string {
  return intFormatter.format(amountMinor);
}

export function shortId(id: string): string {
  return id.length > 13 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

export function formatTime(iso: string | null): string {
  if (!iso) return "N/A";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString("en-IN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function generateIdempotencyKey(prefix = "viva"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function fetchHealth(): Promise<{ ok: boolean; data: HealthResponse }> {
  const response = await fetch(`${API_BASE_URL}/api/v1/health`, { cache: "no-store" });
  const data = (await response.json()) as HealthResponse;
  return { ok: response.ok, data };
}

export async function fetchAccounts(): Promise<AccountResponse[]> {
  const response = await fetch(`${API_BASE_URL}/api/v1/accounts`, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Failed to fetch accounts (HTTP ${response.status})`);
  }
  return (await response.json()) as AccountResponse[];
}

export async function fetchTransfers(): Promise<TransferSummaryResponse[]> {
  const response = await fetch(`${API_BASE_URL}/api/v1/transfers`, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Failed to fetch transfers (HTTP ${response.status})`);
  }
  return (await response.json()) as TransferSummaryResponse[];
}

export async function fetchOutbox(): Promise<OutboxOverviewResponse> {
  const response = await fetch(`${API_BASE_URL}/api/v1/outbox`, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Failed to fetch outbox (HTTP ${response.status})`);
  }
  return (await response.json()) as OutboxOverviewResponse;
}

export async function postTransfer(
  idempotencyKey: string,
  payload: TransferRequest,
  actionLabel = "Send Transfer"
): Promise<TransferCallResult> {
  const started = performance.now();
  const response = await fetch(`${API_BASE_URL}/api/v1/transfers`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const latencyMs = Math.round(performance.now() - started);

  let body: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { raw: text };
    }
  }

  return {
    status: response.status,
    latencyMs,
    body,
    rateLimitRemaining: response.headers.get("X-RateLimit-Remaining"),
    rateLimitLimit: response.headers.get("X-RateLimit-Limit"),
    retryAfter: response.headers.get("Retry-After"),
    actionLabel,
    sentPayload: payload,
    idempotencyKey,
  };
}
