package com.paycore.ledger.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.paycore.common.ApiError;
import com.paycore.common.ApiException;
import com.paycore.ledger.api.dto.TransferRequest;
import com.paycore.ledger.api.dto.TransferResponse;
import com.paycore.ledger.api.dto.TransferSummaryResponse;
import com.paycore.ledger.api.dto.TransferSummaryResponse.LedgerEntryResponse;
import com.paycore.ledger.domain.LedgerEntry;
import com.paycore.ledger.domain.LedgerTransaction;
import com.paycore.ledger.repository.LedgerEntryRepository;
import com.paycore.ledger.repository.LedgerTransactionRepository;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Orchestrates idempotent double-entry transfers, metrics recording, and read-only transfer history queries.
 */
@Service
public class TransferService {

    public static final String METRIC_TRANSFERS_TOTAL = "paycore.transfers.total";
    public static final String METRIC_TRANSFERS_LATENCY = "paycore.transfers.latency";

    private static final Logger log = LoggerFactory.getLogger(TransferService.class);
    private static final int MAX_IDEMPOTENCY_KEY_LENGTH = 128;

    private final IdempotencyService idempotencyService;
    private final TransferExecutionService transferExecutionService;
    private final LedgerTransactionRepository transactionRepository;
    private final LedgerEntryRepository entryRepository;
    private final ObjectMapper objectMapper;

    private final Counter postedCounter;
    private final Counter replayCounter;
    private final Counter conflictCounter;
    private final Counter failedCounter;
    private final Timer transferLatencyTimer;

    public TransferService(
            IdempotencyService idempotencyService,
            TransferExecutionService transferExecutionService,
            LedgerTransactionRepository transactionRepository,
            LedgerEntryRepository entryRepository,
            ObjectMapper objectMapper,
            MeterRegistry meterRegistry
    ) {
        this.idempotencyService = idempotencyService;
        this.transferExecutionService = transferExecutionService;
        this.transactionRepository = transactionRepository;
        this.entryRepository = entryRepository;
        this.objectMapper = objectMapper;

        this.postedCounter = buildTransferCounter(meterRegistry, "posted");
        this.replayCounter = buildTransferCounter(meterRegistry, "idempotent_replay");
        this.conflictCounter = buildTransferCounter(meterRegistry, "conflict");
        this.failedCounter = buildTransferCounter(meterRegistry, "failed");
        this.transferLatencyTimer = Timer.builder(METRIC_TRANSFERS_LATENCY)
                .description("Duration of transfer execution requests")
                .publishPercentileHistogram(true)
                .publishPercentiles(0.5, 0.95, 0.99)
                .register(meterRegistry);
    }

    /**
     * Claims the idempotency key, executes the atomic transfer + outbox write if newly claimed,
     * and persists the final response or failure state on the idempotency key record.
     */
    public ResponseEntity<JsonNode> submitTransfer(String rawIdempotencyKey, TransferRequest request) {
        long startNanos = System.nanoTime();
        try {
            String idempotencyKey = validateIdempotencyKey(rawIdempotencyKey);
            if (request.fromAccountId().equals(request.toAccountId())) {
                failedCounter.increment();
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "SELF_TRANSFER_NOT_ALLOWED",
                        "fromAccountId and toAccountId must be different"
                );
            }

            String requestHash = idempotencyService.computeRequestHash(request);
            IdempotencyService.ClaimResult claim;
            try {
                claim = idempotencyService.claimKey(idempotencyKey, requestHash);
            } catch (ApiException ex) {
                if (ex.getStatus() == HttpStatus.CONFLICT) {
                    conflictCounter.increment();
                } else {
                    failedCounter.increment();
                }
                throw ex;
            }

            if (claim.isReplay()) {
                if (claim.httpStatus() >= 200 && claim.httpStatus() < 300) {
                    replayCounter.increment();
                } else {
                    failedCounter.increment();
                }
                return ResponseEntity.status(claim.httpStatus()).body(claim.responseBody());
            }

            try {
                TransferResponse response = transferExecutionService.execute(idempotencyKey, request);
                JsonNode responseJson = objectMapper.valueToTree(response);
                idempotencyService.markCompleted(idempotencyKey, HttpStatus.OK.value(), responseJson);
                postedCounter.increment();
                return ResponseEntity.ok(responseJson);
            } catch (ApiException ex) {
                failedCounter.increment();
                recordFailureSafely(idempotencyKey, ex.getStatus().value(), ApiError.of(ex.getError(), ex.getMessage()));
                throw ex;
            } catch (RuntimeException ex) {
                failedCounter.increment();
                recordFailureSafely(
                        idempotencyKey,
                        HttpStatus.INTERNAL_SERVER_ERROR.value(),
                        ApiError.of("TRANSFER_FAILED", "Transfer failed unexpectedly")
                );
                throw ex;
            }
        } finally {
            transferLatencyTimer.record(System.nanoTime() - startNanos, java.util.concurrent.TimeUnit.NANOSECONDS);
        }
    }

    /**
     * Returns the 50 most recent ledger transactions along with their double-entry debit/credit rows.
     */
    @Transactional(readOnly = true)
    public List<TransferSummaryResponse> listRecentTransfers() {
        List<LedgerTransaction> transactions = transactionRepository.findTop50ByOrderByCreatedAtDesc();
        if (transactions.isEmpty()) {
            return List.of();
        }

        List<UUID> txIds = transactions.stream().map(LedgerTransaction::getId).toList();
        Map<UUID, List<LedgerEntryResponse>> entriesByTx = entryRepository
                .findByTransactionIdInWithAccount(txIds).stream()
                .collect(Collectors.groupingBy(
                        entry -> entry.getTransaction().getId(),
                        Collectors.mapping(TransferService::toEntryResponse, Collectors.toList())
                ));

        return transactions.stream()
                .map(tx -> new TransferSummaryResponse(
                        tx.getId(),
                        tx.getIdempotencyKey(),
                        tx.getDescription(),
                        tx.getStatus().name(),
                        tx.getCreatedAt(),
                        entriesByTx.getOrDefault(tx.getId(), Collections.emptyList())
                ))
                .toList();
    }

    private static Counter buildTransferCounter(MeterRegistry registry, String status) {
        return Counter.builder(METRIC_TRANSFERS_TOTAL)
                .description("Total number of transfer requests grouped by outcome status")
                .tag("status", status)
                .register(registry);
    }

    private String validateIdempotencyKey(String rawKey) {
        if (rawKey == null || rawKey.isBlank()) {
            failedCounter.increment();
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_IDEMPOTENCY_KEY",
                    "Header 'Idempotency-Key' is required and must not be blank"
            );
        }
        String trimmed = rawKey.trim();
        if (trimmed.length() > MAX_IDEMPOTENCY_KEY_LENGTH) {
            failedCounter.increment();
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_IDEMPOTENCY_KEY",
                    "Header 'Idempotency-Key' must not exceed " + MAX_IDEMPOTENCY_KEY_LENGTH + " characters"
            );
        }
        return trimmed;
    }

    private void recordFailureSafely(String idempotencyKey, int httpStatus, ApiError errorBody) {
        try {
            idempotencyService.markFailed(idempotencyKey, httpStatus, objectMapper.valueToTree(errorBody));
        } catch (RuntimeException markEx) {
            log.warn("Failed to mark idempotency key '{}' as FAILED", idempotencyKey, markEx);
        }
    }

    private static LedgerEntryResponse toEntryResponse(LedgerEntry entry) {
        return new LedgerEntryResponse(
                entry.getId(),
                entry.getAccount().getId(),
                entry.getAccount().getAccountCode(),
                entry.getDirection().name(),
                entry.getAmountMinor(),
                entry.getCreatedAt()
        );
    }
}
