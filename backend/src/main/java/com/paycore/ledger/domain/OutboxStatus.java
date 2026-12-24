package com.paycore.ledger.domain;

/**
 * Delivery state of a transactional outbox event.
 */
public enum OutboxStatus {
    PENDING,
    PUBLISHED,
    FAILED
}
