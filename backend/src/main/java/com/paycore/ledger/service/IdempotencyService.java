package com.paycore.ledger.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.paycore.common.ApiError;
import com.paycore.common.ApiException;
import com.paycore.ledger.api.dto.TransferRequest;
import com.paycore.ledger.domain.IdempotencyKey;
import com.paycore.ledger.domain.IdempotencyStatus;
import com.paycore.ledger.repository.IdempotencyKeyRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Manages the {@code idempotency_keys} state machine using short {@code REQUIRES_NEW} transactions.
 */
@Service
public class IdempotencyService {

    private final IdempotencyKeyRepository idempotencyKeyRepository;
    private final ObjectMapper objectMapper;

    public IdempotencyService(IdempotencyKeyRepository idempotencyKeyRepository, ObjectMapper objectMapper) {
        this.idempotencyKeyRepository = idempotencyKeyRepository;
        this.objectMapper = objectMapper;
    }

    /**
     * Computes a deterministic SHA-256 hex digest over the canonical transfer request fields.
     */
    public String computeRequestHash(TransferRequest request) {
        Map<String, Object> canonical = new LinkedHashMap<>();
        canonical.put("fromAccountId", request.fromAccountId().toString());
        canonical.put("toAccountId", request.toAccountId().toString());
        canonical.put("amountMinor", request.amountMinor());
        canonical.put("currency", request.currency());
        canonical.put("description", request.description());

        try {
            byte[] jsonBytes = objectMapper.writeValueAsString(canonical).getBytes(StandardCharsets.UTF_8);
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(jsonBytes);
            return HexFormat.of().formatHex(digest);
        } catch (JsonProcessingException | NoSuchAlgorithmException ex) {
            throw new IllegalStateException("Failed to compute idempotency request hash", ex);
        }
    }

    /**
     * Atomically claims a new idempotency key as {@code IN_PROGRESS}, or returns the cached replay
     * response if the key already completed/failed with a matching request hash.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public ClaimResult claimKey(String idempotencyKey, String requestHash) {
        int inserted = idempotencyKeyRepository.tryInsertInProgress(idempotencyKey, requestHash);
        if (inserted == 1) {
            return ClaimResult.claimed();
        }

        IdempotencyKey existing = idempotencyKeyRepository.findById(idempotencyKey)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.CONFLICT,
                        "IDEMPOTENCY_CONFLICT",
                        "Transfer with this idempotency key is currently in progress"
                ));

        if (!existing.getRequestHash().equals(requestHash)) {
            throw new ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "IDEMPOTENCY_KEY_REUSED",
                    "Idempotency key reused with different request payload"
            );
        }

        if (existing.getStatus() == IdempotencyStatus.IN_PROGRESS) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "IDEMPOTENCY_CONFLICT",
                    "Transfer with this idempotency key is currently in progress"
            );
        }

        if (existing.getStatus() == IdempotencyStatus.COMPLETED) {
            int httpStatus = existing.getHttpStatus() != null ? existing.getHttpStatus() : HttpStatus.OK.value();
            return ClaimResult.replay(httpStatus, existing.getResponseBody());
        }

        int httpStatus = existing.getHttpStatus() != null ? existing.getHttpStatus() : HttpStatus.UNPROCESSABLE_ENTITY.value();
        JsonNode body = existing.getResponseBody() != null
                ? existing.getResponseBody()
                : objectMapper.valueToTree(ApiError.of("TRANSFER_FAILED", "Previous transfer with this idempotency key failed"));
        return ClaimResult.replay(httpStatus, body);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void markCompleted(String idempotencyKey, int httpStatus, JsonNode responseBody) {
        IdempotencyKey record = idempotencyKeyRepository.findById(idempotencyKey)
                .orElseThrow(() -> new IllegalStateException("Missing idempotency key record: " + idempotencyKey));
        record.setStatus(IdempotencyStatus.COMPLETED);
        record.setHttpStatus(httpStatus);
        record.setResponseBody(responseBody);
        idempotencyKeyRepository.saveAndFlush(record);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void markFailed(String idempotencyKey, int httpStatus, JsonNode responseBody) {
        idempotencyKeyRepository.findById(idempotencyKey).ifPresent(record -> {
            record.setStatus(IdempotencyStatus.FAILED);
            record.setHttpStatus(httpStatus);
            record.setResponseBody(responseBody);
            idempotencyKeyRepository.saveAndFlush(record);
        });
    }

    public record ClaimResult(boolean isReplay, int httpStatus, JsonNode responseBody) {
        public static ClaimResult claimed() {
            return new ClaimResult(false, 0, null);
        }

        public static ClaimResult replay(int httpStatus, JsonNode responseBody) {
            return new ClaimResult(true, httpStatus, responseBody);
        }
    }
}
