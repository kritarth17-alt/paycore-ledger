# ADR 003: Idempotency-Key State Machine & Transactional Outbox

## Status
Accepted

## Context
Payment clients retry on network timeouts. Without idempotency, retries cause double-debits. Similarly, publishing to Kafka/Redpanda directly inside a controller risks dual-write inconsistency if the broker fails after a DB commit.

## Decision
1. **Idempotency-Key State Machine:** Every `POST /api/v1/transfers` requires an `Idempotency-Key` header hashed with SHA-256 against the request payload. States transition `IN_PROGRESS -> COMPLETED | FAILED`. Replays return the cached `200 OK` response; payload mismatches return `422`; in-flight duplicates return `409`.
2. **Transactional Outbox:** Transfer events are written to `outbox_events` inside the same `@Transactional` boundary as the ledger entries. A background relay polls `PENDING` rows using `FOR UPDATE SKIP LOCKED` and publishes to Redpanda (`paycore.transfers.v1`).

## Consequences
- Guarantees exactly-once ledger execution and at-least-once event delivery without distributed 2PC transactions.
- Multiple backend replicas can run the outbox relay safely without double-publishing.
