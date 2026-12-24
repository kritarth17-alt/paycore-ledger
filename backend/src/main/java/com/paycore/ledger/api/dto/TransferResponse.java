package com.paycore.ledger.api.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * Response payload returned upon successful transfer posting (and replayed on idempotent retries).
 */
public record TransferResponse(
        UUID transactionId,
        String status,
        UUID fromAccountId,
        UUID toAccountId,
        Long amountMinor,
        String currency,
        Long fromBalanceMinor,
        Long toBalanceMinor,
        Instant createdAt
) {
}
