package com.paycore.ledger.api;

import com.fasterxml.jackson.databind.JsonNode;
import com.paycore.ledger.api.dto.TransferRequest;
import com.paycore.ledger.api.dto.TransferSummaryResponse;
import com.paycore.ledger.service.TransferService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * REST endpoints for submitting idempotent double-entry transfers and inspecting recent history.
 */
@RestController
@RequestMapping("/api/v1/transfers")
public class TransferController {

    private final TransferService transferService;

    public TransferController(TransferService transferService) {
        this.transferService = transferService;
    }

    /**
     * Submits an atomic double-entry transfer guarded by the required {@code Idempotency-Key} header.
     */
    @PostMapping
    public ResponseEntity<JsonNode> createTransfer(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody TransferRequest request
    ) {
        return transferService.submitTransfer(idempotencyKey, request);
    }

    /**
     * Lists the 50 most recent ledger transactions along with their debit and credit entries.
     */
    @GetMapping
    public List<TransferSummaryResponse> listRecentTransfers() {
        return transferService.listRecentTransfers();
    }
}
