package com.paycore.ledger;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.paycore.ledger.domain.Account;
import com.paycore.ledger.domain.EntryDirection;
import com.paycore.ledger.domain.IdempotencyKey;
import com.paycore.ledger.domain.IdempotencyStatus;
import com.paycore.ledger.domain.LedgerEntry;
import com.paycore.ledger.domain.LedgerTransaction;
import com.paycore.ledger.domain.OutboxEvent;
import com.paycore.ledger.domain.OutboxStatus;
import com.paycore.ledger.domain.TransactionStatus;
import com.paycore.ledger.repository.AccountRepository;
import com.paycore.ledger.repository.IdempotencyKeyRepository;
import com.paycore.ledger.repository.LedgerEntryRepository;
import com.paycore.ledger.repository.LedgerTransactionRepository;
import com.paycore.ledger.repository.OutboxEventRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@Testcontainers
class LedgerSchemaIntegrationTest {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    private AccountRepository accountRepository;

    @Autowired
    private LedgerTransactionRepository transactionRepository;

    @Autowired
    private LedgerEntryRepository entryRepository;

    @Autowired
    private IdempotencyKeyRepository idempotencyKeyRepository;

    @Autowired
    private OutboxEventRepository outboxEventRepository;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void flywayMigrationsSeedFiveAccountsAndHibernateValidatesSchema() {
        List<Account> accounts = accountRepository.findAllByOrderByAccountCodeAsc();

        assertThat(accounts).hasSize(5);

        Map<String, Long> balancesByCode = accounts.stream()
                .collect(Collectors.toMap(Account::getAccountCode, Account::getBalanceMinor));

        assertThat(balancesByCode).containsEntry("ACC-TREASURY", 10_000_000L)
                .containsEntry("ACC-ALICE", 500_000L)
                .containsEntry("ACC-BOB", 300_000L)
                .containsEntry("ACC-CHARLIE", 200_000L)
                .containsEntry("ACC-MERCHANT", 100_000L);
    }

    @Test
    void negativeAccountBalanceIsRejectedByCheckConstraint() {
        Account invalid = new Account("ACC-NEGATIVE", "Invalid Account", "INR", -100L);

        assertThatThrownBy(() -> accountRepository.saveAndFlush(invalid))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @Transactional
    void repositoriesPersistLedgerGraphJsonbAndOrderedLocks() {
        Account alice = accountRepository.findByAccountCode("ACC-ALICE").orElseThrow();
        Account bob = accountRepository.findByAccountCode("ACC-BOB").orElseThrow();

        List<Account> locked = accountRepository.findAllByIdInForUpdateOrdered(List.of(bob.getId(), alice.getId()));
        assertThat(locked).hasSize(2);
        assertThat(locked.get(0).getId().toString().compareTo(locked.get(1).getId().toString())).isLessThan(0);

        LedgerTransaction tx = transactionRepository.saveAndFlush(
                new LedgerTransaction("idem-schema-test-1", "Schema test transfer", TransactionStatus.POSTED)
        );

        LedgerEntry debit = entryRepository.saveAndFlush(new LedgerEntry(tx, alice, EntryDirection.DEBIT, 1000L));
        LedgerEntry credit = entryRepository.saveAndFlush(new LedgerEntry(tx, bob, EntryDirection.CREDIT, 1000L));
        assertThat(entryRepository.findByTransactionIdOrderByCreatedAtAsc(tx.getId()))
                .extracting(LedgerEntry::getId)
                .containsExactly(debit.getId(), credit.getId());

        ObjectNode cachedJson = objectMapper.createObjectNode().put("transactionId", tx.getId().toString());
        IdempotencyKey idem = new IdempotencyKey("idem-schema-test-1", "a".repeat(64), IdempotencyStatus.COMPLETED);
        idem.setHttpStatus(201);
        idem.setResponseBody(cachedJson);
        idempotencyKeyRepository.saveAndFlush(idem);

        OutboxEvent event = outboxEventRepository.saveAndFlush(
                new OutboxEvent("LEDGER_TRANSACTION", tx.getId(), "TRANSFER_COMPLETED", cachedJson)
        );
        assertThat(outboxEventRepository.findByStatusOrderByCreatedAtAsc(OutboxStatus.PENDING))
                .extracting(OutboxEvent::getId)
                .contains(event.getId());
    }
}
