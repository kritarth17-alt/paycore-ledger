# ADR 001: Double-Entry Ledger Using Integer Minor Units

## Status
Accepted

## Context
Floating-point types (`FLOAT`, `DOUBLE`) introduce binary rounding errors in financial arithmetic. Even arbitrary-precision `DECIMAL` types add unnecessary serialization overhead when all ledger operations occur in discrete currency subunits.

## Decision
All monetary values are stored as PostgreSQL `BIGINT` (`balance_minor`, `amount_minor`) representing integer minor units (e.g., paise for INR, cents for USD). Every transfer writes two immutable rows to `ledger_entries` (`DEBIT` and `CREDIT`), enforcing strict balance conservation (`SUM(DEBIT) == SUM(CREDIT)`).

## Consequences
- Zero floating-point drift across concurrent transfers.
- Exact integer conservation verifiable via a single SQL aggregate.
- UI/API consumers format minor units at the presentation edge only.
