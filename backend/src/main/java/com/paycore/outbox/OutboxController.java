package com.paycore.outbox;

import com.paycore.ledger.domain.OutboxEvent;
import com.paycore.ledger.domain.OutboxStatus;
import com.paycore.ledger.repository.OutboxEventRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Exposes read-only visibility into the transactional outbox feed and status counts.
 */
@RestController
@RequestMapping("/api/v1/outbox")
public class OutboxController {

    private final OutboxEventRepository outboxEventRepository;

    public OutboxController(OutboxEventRepository outboxEventRepository) {
        this.outboxEventRepository = outboxEventRepository;
    }

    /**
     * Returns status counts and the 50 most recent outbox events ordered newest first.
     */
    @GetMapping
    @Transactional(readOnly = true)
    public OutboxOverviewResponse getOutboxOverview() {
        long pending = outboxEventRepository.countByStatus(OutboxStatus.PENDING);
        long published = outboxEventRepository.countByStatus(OutboxStatus.PUBLISHED);
        long failed = outboxEventRepository.countByStatus(OutboxStatus.FAILED);

        List<OutboxEventSummary> events = outboxEventRepository.findTop50ByOrderByCreatedAtDesc().stream()
                .map(OutboxEventSummary::from)
                .toList();

        return new OutboxOverviewResponse(new OutboxCounts(pending, published, failed), events);
    }

    public record OutboxOverviewResponse(OutboxCounts counts, List<OutboxEventSummary> events) {
    }

    public record OutboxCounts(long pending, long published, long failed) {
    }

    public record OutboxEventSummary(
            UUID id,
            UUID aggregateId,
            String eventType,
            String status,
            int retryCount,
            Instant createdAt,
            Instant publishedAt
    ) {
        static OutboxEventSummary from(OutboxEvent event) {
            return new OutboxEventSummary(
                    event.getId(),
                    event.getAggregateId(),
                    event.getEventType(),
                    event.getStatus().name(),
                    event.getRetryCount(),
                    event.getCreatedAt(),
                    event.getPublishedAt()
            );
        }
    }
}
