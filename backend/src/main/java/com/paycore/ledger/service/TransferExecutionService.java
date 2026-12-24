package com.paycore.ledger.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.paycore.common.ApiException;
import com.paycore.ledger.api.dto.TransferRequest;
import com.paycore.ledger.api.dto.TransferResponse;
import com.paycore.ledger.domain.Account;
import com.paycore.ledger.domain.EntryDirection;
import com.paycore.ledger.domain.LedgerEntry;
import com.paycore.ledger.domain.LedgerTransaction;
import com.paycore.ledger.domain.OutboxEvent;
import com.paycore.ledger.domain.TransactionStatus;
import com.paycore.ledger.repository.AccountRepository;
import com.paycore.ledger.repository.LedgerEntryRepository;
import com.paycore.ledger.repository.LedgerTransactionRepository;
import com.paycore.ledger.repository.OutboxEventRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Executes the atomic double-entry ledger write and transactional outbox insertion
 * inside a single database transaction with deadlock-free ascending UUID row locking.
 */
@Service
public class TransferExecutionService {

    private static final String OUTBOX_AGGREGATE_TYPE = "TRANSFER";
    private static final String OUTBOX_EVENT_TYPE = "TRANSFER_POSTED";

    private final AccountRepository accountRepository;
    private final LedgerTransactionRepository transactionRepository;
    private final LedgerEntryRepository entryRepository;
    private final OutboxEventRepository outboxEventRepository;
    private final ObjectMapper objectMapper;

    public TransferExecutionService(
            AccountRepository accountRepository,
            LedgerTransactionRepository transactionRepository,
            LedgerEntryRepository entryRepository,
            OutboxEventRepository outboxEventRepository,
            ObjectMapper objectMapper
    ) {
        this.accountRepository = accountRepository;
        this.transactionRepository = transactionRepository;
        this.entryRepository = entryRepository;
        this.outboxEventRepository = outboxEventRepository;
        this.objectMapper = objectMapper;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public TransferResponse execute(String idempotencyKey, TransferRequest request) {
        List<UUID> accountIds = List.of(request.fromAccountId(), request.toAccountId());
        Map<UUID, Account> lockedAccounts = accountRepository.findAllByIdInForUpdateOrdered(accountIds).stream()
                .collect(Collectors.toMap(Account::getId, Function.identity()));

        Account fromAccount = lockedAccounts.get(request.fromAccountId());
        if (fromAccount == null) {
            throw new ApiException(
                    HttpStatus.NOT_FOUND,
                    "ACCOUNT_NOT_FOUND",
                    "Source account not found: " + request.fromAccountId()
            );
        }

        Account toAccount = lockedAccounts.get(request.toAccountId());
        if (toAccount == null) {
            throw new ApiException(
                    HttpStatus.NOT_FOUND,
                    "ACCOUNT_NOT_FOUND",
                    "Destination account not found: " + request.toAccountId()
            );
        }

        String fromCurrency = fromAccount.getCurrency().trim();
        String toCurrency = toAccount.getCurrency().trim();
        if (!fromCurrency.equals(request.currency()) || !toCurrency.equals(request.currency())) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "CURRENCY_MISMATCH",
                    "Account currencies must match transfer currency " + request.currency()
            );
        }

        long amountMinor = request.amountMinor();
        if (fromAccount.getBalanceMinor() < amountMinor) {
            throw new ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "INSUFFICIENT_FUNDS",
                    "Insufficient funds"
            );
        }

        long newFromBalance = fromAccount.getBalanceMinor() - amountMinor;
        long newToBalance;
        try {
            newToBalance = Math.addExact(toAccount.getBalanceMinor(), amountMinor);
        } catch (ArithmeticException ex) {
            throw new ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "BALANCE_OVERFLOW",
                    "Destination account balance would exceed maximum supported value"
            );
        }

        fromAccount.setBalanceMinor(newFromBalance);
        toAccount.setBalanceMinor(newToBalance);

        LedgerTransaction transaction = transactionRepository.saveAndFlush(
                new LedgerTransaction(idempotencyKey, request.description(), TransactionStatus.POSTED)
        );

        entryRepository.saveAndFlush(new LedgerEntry(transaction, fromAccount, EntryDirection.DEBIT, amountMinor));
        entryRepository.saveAndFlush(new LedgerEntry(transaction, toAccount, EntryDirection.CREDIT, amountMinor));

        TransferResponse response = new TransferResponse(
                transaction.getId(),
                TransactionStatus.POSTED.name(),
                fromAccount.getId(),
                toAccount.getId(),
                amountMinor,
                request.currency(),
                newFromBalance,
                newToBalance,
                transaction.getCreatedAt()
        );

        JsonNode eventPayload = objectMapper.valueToTree(response);
        outboxEventRepository.saveAndFlush(
                new OutboxEvent(OUTBOX_AGGREGATE_TYPE, transaction.getId(), OUTBOX_EVENT_TYPE, eventPayload)
        );

        return response;
    }
}
