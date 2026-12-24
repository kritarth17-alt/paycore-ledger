export type ServiceState = "UP" | "DOWN" | "CHECKING";

export interface HealthResponse {
  status: string;
  postgres: "UP" | "DOWN";
  redis: "UP" | "DOWN";
  timestamp: string;
}

export interface HealthViewState {
  backend: ServiceState;
  postgres: ServiceState;
  redis: ServiceState;
  lastChecked: string | null;
}

export interface AccountResponse {
  id: string;
  accountCode: string;
  ownerName: string;
  currency: string;
  balanceMinor: number;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface TransferRequest {
  fromAccountId: string;
  toAccountId: string;
  amountMinor: number;
  currency: string;
  description?: string;
}

export interface TransferResponse {
  transactionId: string;
  status: string;
  fromAccountId: string;
  toAccountId: string;
  amountMinor: number;
  currency: string;
  fromBalanceMinor: number;
  toBalanceMinor: number;
  createdAt: string;
}

export interface LedgerEntryResponse {
  id: string;
  accountId: string;
  accountCode: string;
  direction: "DEBIT" | "CREDIT";
  amountMinor: number;
  createdAt: string;
}

export interface TransferSummaryResponse {
  transactionId: string;
  idempotencyKey: string;
  description: string | null;
  status: string;
  createdAt: string;
  entries: LedgerEntryResponse[];
}

export interface OutboxCounts {
  pending: number;
  published: number;
  failed: number;
}

export interface OutboxEventSummary {
  id: string;
  aggregateId: string;
  eventType: string;
  status: "PENDING" | "PUBLISHED" | "FAILED";
  retryCount: number;
  createdAt: string;
  publishedAt: string | null;
}

export interface OutboxOverviewResponse {
  counts: OutboxCounts;
  events: OutboxEventSummary[];
}

export interface TransferCallResult {
  status: number;
  latencyMs: number;
  body: unknown;
  rateLimitRemaining: string | null;
  rateLimitLimit: string | null;
  retryAfter: string | null;
  actionLabel: string;
  sentPayload: TransferRequest;
  idempotencyKey: string;
}

export interface StormResultSummary {
  mode: "random" | "duplicate";
  totalFired: number;
  ok200: number;
  conflict409: number;
  unprocessable422: number;
  rateLimited429: number;
  serverErrors500: number;
  otherErrors: number;
  elapsedMs: number;
  balanceBeforeMinor: number;
  balanceAfterMinor: number;
  conserved: boolean;
  uniqueTxIds: number;
  sharedKey?: string;
}
