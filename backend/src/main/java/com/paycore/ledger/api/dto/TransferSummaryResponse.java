package com.paycore.ledger.api.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Read-only view of a ledger transaction with its immutable double-entry rows.
 */
public record TransferSummaryResponse(
        UUID transactionId,
        String idempotencyKey,
        String description,
        String status,
        Instant createdAt,
        List<LedgerEntryResponse> entries
) {
    public record LedgerEntryResponse(
            UUID id,
            UUID accountId,
            String accountCode,
            String direction,
            Long amountMinor,
            Instant createdAt
    ) {
    }
}
