package com.paycore.outbox;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuration settings for the transactional outbox Kafka/Redpanda relay.
 */
@ConfigurationProperties(prefix = "paycore.outbox")
public record OutboxProperties(
        boolean enabled,
        long pollIntervalMs,
        int batchSize,
        int maxRetries,
        String topic,
        long publishTimeoutSeconds
) {
    public OutboxProperties {
        if (pollIntervalMs <= 0) {
            pollIntervalMs = 500L;
        }
        if (batchSize <= 0) {
            batchSize = 50;
        }
        if (maxRetries <= 0) {
            maxRetries = 5;
        }
        if (topic == null || topic.isBlank()) {
            topic = "paycore.transfers.v1";
        }
        if (publishTimeoutSeconds <= 0) {
            publishTimeoutSeconds = 5L;
        }
    }
}
