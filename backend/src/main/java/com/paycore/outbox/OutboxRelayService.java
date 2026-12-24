package com.paycore.outbox;

import com.paycore.ledger.domain.OutboxEvent;
import com.paycore.ledger.domain.OutboxStatus;
import com.paycore.ledger.repository.OutboxEventRepository;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * Polls pending rows from {@code outbox_events} using {@code FOR UPDATE SKIP LOCKED},
 * publishes them synchronously to Redpanda/Kafka, and marks rows {@code PUBLISHED} or {@code FAILED}.
 */
@Service
public class OutboxRelayService {

    private static final Logger log = LoggerFactory.getLogger(OutboxRelayService.class);

    private final OutboxEventRepository outboxEventRepository;
    private final KafkaTemplate<String, String> kafkaTemplate;
    private final OutboxProperties properties;
    private final Counter publishedCounter;
    private final Counter errorCounter;

    public OutboxRelayService(
            OutboxEventRepository outboxEventRepository,
            KafkaTemplate<String, String> kafkaTemplate,
            OutboxProperties properties,
            MeterRegistry meterRegistry
    ) {
        this.outboxEventRepository = outboxEventRepository;
        this.kafkaTemplate = kafkaTemplate;
        this.properties = properties;
        this.publishedCounter = Counter.builder("paycore.outbox.published.total")
                .description("Total outbox events successfully published to Kafka/Redpanda")
                .register(meterRegistry);
        this.errorCounter = Counter.builder("paycore.outbox.errors")
                .description("Total outbox event publish failures")
                .register(meterRegistry);
        Gauge.builder("paycore.outbox.pending.gauge", outboxEventRepository,
                        repo -> repo.countByStatus(OutboxStatus.PENDING))
                .description("Current number of pending outbox events awaiting relay")
                .register(meterRegistry);
    }

    /**
     * Scheduled poll loop gated by {@code paycore.outbox.enabled}.
     */
    @Scheduled(fixedDelayString = "${paycore.outbox.poll-interval-ms:500}")
    public void scheduledRelay() {
        if (!properties.enabled()) {
            return;
        }
        relayPendingEvents();
    }

    /**
     * Claims up to {@code batchSize} {@code PENDING} events with {@code FOR UPDATE SKIP LOCKED},
     * waits for synchronous broker acknowledgement, and updates row statuses atomically.
     *
     * @return number of events successfully published in this batch
     */
    @Transactional
    public int relayPendingEvents() {
        List<OutboxEvent> batch = outboxEventRepository.findNextPendingBatchForUpdateSkipLocked(properties.batchSize());
        if (batch.isEmpty()) {
            return 0;
        }

        int publishedCount = 0;
        for (OutboxEvent event : batch) {
            String messageKey = event.getAggregateId().toString();
            String payloadJson = event.getPayload().toString();
            try {
                kafkaTemplate.send(properties.topic(), messageKey, payloadJson)
                        .get(properties.publishTimeoutSeconds(), TimeUnit.SECONDS);

                event.setStatus(OutboxStatus.PUBLISHED);
                event.setPublishedAt(Instant.now());
                publishedCounter.increment();
                publishedCount++;
            } catch (Exception ex) {
                if (ex instanceof InterruptedException) {
                    Thread.currentThread().interrupt();
                }
                int nextRetry = event.getRetryCount() + 1;
                event.setRetryCount(nextRetry);
                if (nextRetry >= properties.maxRetries()) {
                    event.setStatus(OutboxStatus.FAILED);
                    log.error(
                            "Outbox event {} exceeded max retries ({}); marking FAILED",
                            event.getId(),
                            properties.maxRetries(),
                            ex
                    );
                } else {
                    log.warn(
                            "Failed to publish outbox event {} (attempt {}/{}): {}",
                            event.getId(),
                            nextRetry,
                            properties.maxRetries(),
                            ex.getMessage()
                    );
                }
                errorCounter.increment();
            }
        }

        outboxEventRepository.saveAllAndFlush(batch);
        return publishedCount;
    }
}
