package com.paycore.ledger.domain;

/**
 * Processing state of an idempotency key record.
 */
public enum IdempotencyStatus {
    IN_PROGRESS,
    COMPLETED,
    FAILED
}
