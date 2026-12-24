# PayCore — Idempotent Payment Ledger & Event-Driven Outbox Engine

A production-grade double-entry payment ledger engineered to guarantee **zero double-spends**, **zero deadlocks**, and **atomic event publishing** under high concurrency.

## Architecture

~~~mermaid
flowchart LR
    Client[Next.js Viva Dashboard / k6] -->|POST /api/v1/transfers + Idempotency-Key| RL[Redis Lua Rate Limiter\nFail-Open]
    RL --> API[Spring Boot 3.4 / Java 21\nTransfer Engine]
    API -->|1. Claim Key + SHA-256 Hash| PG[(PostgreSQL\nDouble-Entry Ledger)]
    API -->|2. SELECT FOR UPDATE\nSorted UUID Order| PG
    API -->|3. Atomic Tx: Ledger + Outbox| PG
    Relay[Outbox Relay\nFOR UPDATE SKIP LOCKED] -->|Poll PENDING| PG
    Relay -->|Publish paycore.transfers.v1| RP[Redpanda / Kafka]
    API -->|/actuator/prometheus| Prom[Prometheus + Grafana]
~~~

## Core Engineering Guarantees
- **Double-Entry Immutability:** All balances and entries use integer minor units (`BIGINT`) with `CHECK (balance_minor >= 0)` and immutable `DEBIT`/`CREDIT` rows.
- **Idempotency-Key State Machine:** SHA-256 payload hashing prevents double-debits (`200` cached replay), blocks concurrent in-flight duplicates (`409 Conflict`), and rejects payload tampering (`422 Unprocessable Entity`).
- **Deadlock-Free Pessimistic Locking:** Accounts are locked via `SELECT ... FOR UPDATE` in deterministic ascending UUID order.
- **Transactional Outbox Pattern:** Events are committed atomically with ledger entries and relayed asynchronously to Redpanda using PostgreSQL `FOR UPDATE SKIP LOCKED`.
- **Fail-Open Redis Rate Limiter:** Atomic Lua sliding-window counter (`429 Too Many Requests` + `Retry-After`) that fails open if Redis is unavailable.

## Verified Concurrency Proofs (Testcontainers)
- **200 Concurrent Duplicate Retries:** 200 parallel threads firing the same `Idempotency-Key` result in strictly **1** debit, **1** credit, **1** outbox event, and **0** `500` errors.
- **500 Concurrent Random Transfers:** 500 parallel transfers across accounts complete with **0** deadlocks, **0** negative balances, and exact integer balance conservation (`initialTotalSum == finalTotalSum`).

## Quickstart (Local)
~~~bash
# 1. Start PostgreSQL, Redis, Redpanda, Prometheus, and Grafana
docker compose up -d

# 2. Run the Spring Boot backend (port 8080)
cd backend && ./mvnw spring-boot:run

# 3. Run the Next.js Live Viva Dashboard (port 3000)
cd frontend && npm install && npm run dev
~~~

| Service | URL |
| :--- | :--- |
| Live Viva Dashboard | `http://localhost:3000` |
| Backend Health API | `http://localhost:8080/api/v1/health` |
| Redpanda Console | `http://localhost:8081` |
| Grafana Metrics | `http://localhost:3001` |
| Prometheus | `http://localhost:9090` |

## Architecture Decision Records
- [ADR 001: Double-Entry Ledger Using Integer Minor Units](docs/adr/001-double-entry-minor-units.md)
- [ADR 002: Deterministic Pessimistic Locking to Eliminate Deadlocks](docs/adr/002-pessimistic-locking-deterministic-order.md)
- [ADR 003: Idempotency-Key State Machine & Transactional Outbox](docs/adr/003-transactional-outbox-and-idempotency.md)
