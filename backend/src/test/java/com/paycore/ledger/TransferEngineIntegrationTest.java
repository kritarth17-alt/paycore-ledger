package com.paycore.ledger;

import com.fasterxml.jackson.databind.JsonNode;
import com.paycore.ledger.api.dto.TransferRequest;
import com.paycore.ledger.domain.Account;
import com.paycore.ledger.domain.EntryDirection;
import com.paycore.ledger.domain.IdempotencyKey;
import com.paycore.ledger.domain.IdempotencyStatus;
import com.paycore.ledger.domain.LedgerEntry;
import com.paycore.ledger.domain.OutboxEvent;
import com.paycore.ledger.domain.OutboxStatus;
import com.paycore.ledger.repository.AccountRepository;
import com.paycore.ledger.repository.IdempotencyKeyRepository;
import com.paycore.ledger.repository.LedgerEntryRepository;
import com.paycore.ledger.repository.OutboxEventRepository;
import com.paycore.ledger.service.IdempotencyService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
                "paycore.outbox.enabled=false",
                "paycore.ratelimit.enabled=false"
        }
)
@Testcontainers
class TransferEngineIntegrationTest {

    private static final UUID ALICE_ID = UUID.fromString("00000000-0000-4000-8000-000000000002");
    private static final UUID BOB_ID = UUID.fromString("00000000-0000-4000-8000-000000000003");

    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private AccountRepository accountRepository;

    @Autowired
    private LedgerEntryRepository entryRepository;

    @Autowired
    private IdempotencyKeyRepository idempotencyKeyRepository;

    @Autowired
    private OutboxEventRepository outboxEventRepository;

    @Autowired
    private IdempotencyService idempotencyService;

    @BeforeEach
    void resetLedgerState() {
        jdbcTemplate.execute("TRUNCATE TABLE outbox_events, ledger_entries, ledger_transactions, idempotency_keys");
        jdbcTemplate.update("UPDATE accounts SET balance_minor = 500000, version = 0 WHERE id = ?", ALICE_ID);
        jdbcTemplate.update("UPDATE accounts SET balance_minor = 300000, version = 0 WHERE id = ?", BOB_ID);
    }

    @Test
    void happyPathTransferUpdatesBalancesEntriesOutboxAndIdempotencyKey() {
        String key = "idem-happy-" + UUID.randomUUID();
        TransferRequest request = new TransferRequest(ALICE_ID, BOB_ID, 25_000L, "INR", "Invoice #1042");

        ResponseEntity<JsonNode> response = postTransfer(key, request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode body = response.getBody();
        assertThat(body).isNotNull();
        UUID txId = UUID.fromString(body.get("transactionId").asText());
        assertThat(body.get("status").asText()).isEqualTo("POSTED");
        assertThat(body.get("fromAccountId").asText()).isEqualTo(ALICE_ID.toString());
        assertThat(body.get("toAccountId").asText()).isEqualTo(BOB_ID.toString());
        assertThat(body.get("amountMinor").asLong()).isEqualTo(25_000L);
        assertThat(body.get("currency").asText()).isEqualTo("INR");
        assertThat(body.get("fromBalanceMinor").asLong()).isEqualTo(475_000L);
        assertThat(body.get("toBalanceMinor").asLong()).isEqualTo(325_000L);
        assertThat(body.get("createdAt").asText()).isNotBlank();

        Account alice = accountRepository.findById(ALICE_ID).orElseThrow();
        Account bob = accountRepository.findById(BOB_ID).orElseThrow();
        assertThat(alice.getBalanceMinor()).isEqualTo(475_000L);
        assertThat(bob.getBalanceMinor()).isEqualTo(325_000L);

        List<LedgerEntry> entries = entryRepository.findByTransactionIdOrderByCreatedAtAsc(txId);
        assertThat(entries).hasSize(2);
        assertThat(entries).anySatisfy(entry -> {
            assertThat(entry.getDirection()).isEqualTo(EntryDirection.DEBIT);
            assertThat(entry.getAccount().getId()).isEqualTo(ALICE_ID);
            assertThat(entry.getAmountMinor()).isEqualTo(25_000L);
        });
        assertThat(entries).anySatisfy(entry -> {
            assertThat(entry.getDirection()).isEqualTo(EntryDirection.CREDIT);
            assertThat(entry.getAccount().getId()).isEqualTo(BOB_ID);
            assertThat(entry.getAmountMinor()).isEqualTo(25_000L);
        });

        List<OutboxEvent> outboxEvents = outboxEventRepository.findByStatusOrderByCreatedAtAsc(OutboxStatus.PENDING);
        assertThat(outboxEvents).hasSize(1);
        OutboxEvent event = outboxEvents.get(0);
        assertThat(event.getAggregateType()).isEqualTo("TRANSFER");
        assertThat(event.getAggregateId()).isEqualTo(txId);
        assertThat(event.getEventType()).isEqualTo("TRANSFER_POSTED");
        assertThat(event.getPayload().get("transactionId").asText()).isEqualTo(txId.toString());

        IdempotencyKey savedKey = idempotencyKeyRepository.findById(key).orElseThrow();
        assertThat(savedKey.getStatus()).isEqualTo(IdempotencyStatus.COMPLETED);
        assertThat(savedKey.getHttpStatus()).isEqualTo(200);
        assertThat(savedKey.getResponseBody().get("transactionId").asText()).isEqualTo(txId.toString());

        ResponseEntity<JsonNode> historyResponse = restTemplate.getForEntity("/api/v1/transfers", JsonNode.class);
        assertThat(historyResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(historyResponse.getBody()).hasSize(1);
        assertThat(historyResponse.getBody().get(0).get("transactionId").asText()).isEqualTo(txId.toString());
        assertThat(historyResponse.getBody().get(0).get("entries")).hasSize(2);
    }

    @Test
    void replayingSameIdempotencyKeyReturnsCachedResponseWithoutDoubleDebit() {
        String key = "idem-replay-" + UUID.randomUUID();
        TransferRequest request = new TransferRequest(ALICE_ID, BOB_ID, 15_000L, "INR", "Subscription");

        ResponseEntity<JsonNode> first = postTransfer(key, request);
        ResponseEntity<JsonNode> second = postTransfer(key, request);

        assertThat(first.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(second.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(second.getBody().get("transactionId").asText())
                .isEqualTo(first.getBody().get("transactionId").asText());
        assertThat(second.getBody()).isEqualTo(first.getBody());

        assertThat(accountRepository.findById(ALICE_ID).orElseThrow().getBalanceMinor()).isEqualTo(485_000L);
        assertThat(accountRepository.findById(BOB_ID).orElseThrow().getBalanceMinor()).isEqualTo(315_000L);
        assertThat(outboxEventRepository.findAll()).hasSize(1);
        assertThat(entryRepository.findAll()).hasSize(2);
    }

    @Test
    void replayingIdempotencyKeyWithDifferentAmountReturnsUnprocessableEntity() {
        String key = "idem-mismatch-" + UUID.randomUUID();
        TransferRequest original = new TransferRequest(ALICE_ID, BOB_ID, 10_000L, "INR", "Order #1");
        TransferRequest altered = new TransferRequest(ALICE_ID, BOB_ID, 20_000L, "INR", "Order #1");

        assertThat(postTransfer(key, original).getStatusCode()).isEqualTo(HttpStatus.OK);

        ResponseEntity<JsonNode> conflict = postTransfer(key, altered);
        assertThat(conflict.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(conflict.getBody().get("message").asText())
                .contains("Idempotency key reused with different request payload");

        assertThat(accountRepository.findById(ALICE_ID).orElseThrow().getBalanceMinor()).isEqualTo(490_000L);
        assertThat(accountRepository.findById(BOB_ID).orElseThrow().getBalanceMinor()).isEqualTo(310_000L);
    }

    @Test
    void insufficientFundsReturnsUnprocessableEntityAndLeavesLedgerAndOutboxUntouched() {
        String key = "idem-insufficient-" + UUID.randomUUID();
        TransferRequest request = new TransferRequest(ALICE_ID, BOB_ID, 999_999L, "INR", "Overdraft attempt");

        ResponseEntity<JsonNode> response = postTransfer(key, request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(response.getBody().get("message").asText()).contains("Insufficient funds");
        assertThat(accountRepository.findById(ALICE_ID).orElseThrow().getBalanceMinor()).isEqualTo(500_000L);
        assertThat(accountRepository.findById(BOB_ID).orElseThrow().getBalanceMinor()).isEqualTo(300_000L);
        assertThat(entryRepository.findAll()).isEmpty();
        assertThat(outboxEventRepository.findAll()).isEmpty();

        IdempotencyKey savedKey = idempotencyKeyRepository.findById(key).orElseThrow();
        assertThat(savedKey.getStatus()).isEqualTo(IdempotencyStatus.FAILED);
        assertThat(savedKey.getHttpStatus()).isEqualTo(422);
    }

    @Test
    void concurrentOppositeDirectionTransfersCompleteWithoutDeadlocksAndConserveBalance() throws Exception {
        int pairs = 10;
        long transferAmount = 1_000L;
        long initialTotal = 500_000L + 300_000L;

        ExecutorService pool = Executors.newFixedThreadPool(pairs * 2);
        CountDownLatch ready = new CountDownLatch(pairs * 2);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<ResponseEntity<JsonNode>>> futures = new ArrayList<>();

        try {
            for (int i = 0; i < pairs; i++) {
                String aToBKey = "idem-conc-ab-" + i;
                String bToAKey = "idem-conc-ba-" + i;
                TransferRequest aToB = new TransferRequest(ALICE_ID, BOB_ID, transferAmount, "INR", "A->B #" + i);
                TransferRequest bToA = new TransferRequest(BOB_ID, ALICE_ID, transferAmount, "INR", "B->A #" + i);

                futures.add(pool.submit(() -> {
                    ready.countDown();
                    start.await();
                    return postTransfer(aToBKey, aToB);
                }));
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    start.await();
                    return postTransfer(bToAKey, bToA);
                }));
            }

            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();

            for (Future<ResponseEntity<JsonNode>> future : futures) {
                ResponseEntity<JsonNode> result = future.get(30, TimeUnit.SECONDS);
                assertThat(result.getStatusCode()).isEqualTo(HttpStatus.OK);
                assertThat(result.getBody().get("status").asText()).isEqualTo("POSTED");
            }
        } finally {
            pool.shutdownNow();
            pool.awaitTermination(5, TimeUnit.SECONDS);
        }

        long aliceFinal = accountRepository.findById(ALICE_ID).orElseThrow().getBalanceMinor();
        long bobFinal = accountRepository.findById(BOB_ID).orElseThrow().getBalanceMinor();

        assertThat(aliceFinal + bobFinal).isEqualTo(initialTotal);
        assertThat(aliceFinal).isEqualTo(500_000L);
        assertThat(bobFinal).isEqualTo(300_000L);
        assertThat(entryRepository.findAll()).hasSize(pairs * 4);
        assertThat(outboxEventRepository.findByStatusOrderByCreatedAtAsc(OutboxStatus.PENDING)).hasSize(pairs * 2);
    }

    @Test
    void validationMissingHeaderAndInProgressConflictReturnStructuredErrors() {
        TransferRequest validReq = new TransferRequest(ALICE_ID, BOB_ID, 500L, "INR", "Header check");
        ResponseEntity<JsonNode> missingHeader = postTransfer(null, validReq);
        assertThat(missingHeader.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(missingHeader.getBody().get("error").asText()).isNotBlank();
        assertThat(missingHeader.getBody().get("timestamp").asText()).isNotBlank();

        TransferRequest selfTransfer = new TransferRequest(ALICE_ID, ALICE_ID, 500L, "INR", "Self transfer");
        ResponseEntity<JsonNode> selfResp = postTransfer("idem-self-" + UUID.randomUUID(), selfTransfer);
        assertThat(selfResp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        String inProgressKey = "idem-inflight-" + UUID.randomUUID();
        String hash = idempotencyService.computeRequestHash(validReq);
        idempotencyKeyRepository.saveAndFlush(new IdempotencyKey(inProgressKey, hash, IdempotencyStatus.IN_PROGRESS));
        ResponseEntity<JsonNode> conflictResp = postTransfer(inProgressKey, validReq);
        assertThat(conflictResp.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(conflictResp.getBody().get("message").asText())
                .contains("currently in progress");
    }

    private ResponseEntity<JsonNode> postTransfer(String idempotencyKey, TransferRequest request) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (idempotencyKey != null) {
            headers.set("Idempotency-Key", idempotencyKey);
        }
        return restTemplate.postForEntity("/api/v1/transfers", new HttpEntity<>(request, headers), JsonNode.class);
    }
}
