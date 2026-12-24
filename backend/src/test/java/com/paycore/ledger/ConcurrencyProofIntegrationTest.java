package com.paycore.ledger;

import com.fasterxml.jackson.databind.JsonNode;
import com.paycore.ledger.api.dto.TransferRequest;
import com.paycore.ledger.domain.Account;
import com.paycore.ledger.repository.AccountRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.actuate.observability.AutoConfigureObservability;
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
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
                "paycore.ratelimit.enabled=false",
                "paycore.outbox.enabled=false",
                "server.tomcat.threads.max=250",
                "server.tomcat.accept-count=250",
                "spring.datasource.hikari.maximum-pool-size=30",
                "spring.datasource.hikari.connection-timeout=15000"
        }
)
@AutoConfigureObservability
@Testcontainers
class ConcurrencyProofIntegrationTest {

    private static final UUID TREASURY_ID = UUID.fromString("00000000-0000-4000-8000-000000000001");
    private static final UUID ALICE_ID = UUID.fromString("00000000-0000-4000-8000-000000000002");
    private static final UUID BOB_ID = UUID.fromString("00000000-0000-4000-8000-000000000003");
    private static final UUID CHARLIE_ID = UUID.fromString("00000000-0000-4000-8000-000000000004");
    private static final UUID MERCHANT_ID = UUID.fromString("00000000-0000-4000-8000-000000000005");

    private static final List<UUID> ALL_ACCOUNTS = List.of(TREASURY_ID, ALICE_ID, BOB_ID, CHARLIE_ID, MERCHANT_ID);

    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private AccountRepository accountRepository;

    @BeforeEach
    void resetSeededAccounts() {
        jdbcTemplate.execute("TRUNCATE TABLE outbox_events, ledger_entries, ledger_transactions, idempotency_keys");
        jdbcTemplate.update("UPDATE accounts SET balance_minor = 10000000, version = 0 WHERE id = ?", TREASURY_ID);
        jdbcTemplate.update("UPDATE accounts SET balance_minor = 500000, version = 0 WHERE id = ?", ALICE_ID);
        jdbcTemplate.update("UPDATE accounts SET balance_minor = 300000, version = 0 WHERE id = ?", BOB_ID);
        jdbcTemplate.update("UPDATE accounts SET balance_minor = 200000, version = 0 WHERE id = ?", CHARLIE_ID);
        jdbcTemplate.update("UPDATE accounts SET balance_minor = 100000, version = 0 WHERE id = ?", MERCHANT_ID);
    }

    @Test
    void proof1_twoHundredConcurrentDuplicateRetriesDebitStrictlyOnce() throws Exception {
        int threads = 200;
        String idempotencyKey = "proof-storm-" + UUID.randomUUID();
        TransferRequest request = new TransferRequest(ALICE_ID, BOB_ID, 1_000L, "INR", "200x idempotency storm");

        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch start = new CountDownLatch(1);
        Set<String> seenTransactionIds = ConcurrentHashMap.newKeySet();
        AtomicInteger okCount = new AtomicInteger();
        AtomicInteger conflictCount = new AtomicInteger();
        List<Future<ResponseEntity<JsonNode>>> futures = new ArrayList<>(threads);

        long startedAt = System.nanoTime();
        try {
            for (int i = 0; i < threads; i++) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    start.await();
                    return postTransfer(idempotencyKey, request);
                }));
            }

            assertThat(ready.await(15, TimeUnit.SECONDS)).isTrue();
            start.countDown();

            for (Future<ResponseEntity<JsonNode>> future : futures) {
                ResponseEntity<JsonNode> resp = future.get(60, TimeUnit.SECONDS);
                int status = resp.getStatusCode().value();
                assertThat(status)
                        .as("Expected only 200 OK or 409 Conflict during duplicate retry storm")
                        .isIn(HttpStatus.OK.value(), HttpStatus.CONFLICT.value());

                if (status == HttpStatus.OK.value()) {
                    okCount.incrementAndGet();
                    assertThat(resp.getBody()).isNotNull();
                    seenTransactionIds.add(resp.getBody().get("transactionId").asText());
                } else {
                    conflictCount.incrementAndGet();
                }
            }
        } finally {
            pool.shutdownNow();
            pool.awaitTermination(10, TimeUnit.SECONDS);
        }

        long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
        System.out.printf("PROOF 1 (200 duplicate retries): ok=%d, conflict=%d, elapsed=%dms%n",
                okCount.get(), conflictCount.get(), elapsedMs);

        assertThat(okCount.get()).isGreaterThanOrEqualTo(1);
        assertThat(seenTransactionIds).hasSize(1);

        long aliceBalance = accountRepository.findById(ALICE_ID).orElseThrow().getBalanceMinor();
        long bobBalance = accountRepository.findById(BOB_ID).orElseThrow().getBalanceMinor();
        assertThat(aliceBalance).isEqualTo(499_000L);
        assertThat(bobBalance).isEqualTo(301_000L);

        Integer txCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM ledger_transactions WHERE idempotency_key = ?",
                Integer.class,
                idempotencyKey
        );
        Integer entryCount = jdbcTemplate.queryForObject(
                """
                SELECT COUNT(*) FROM ledger_entries e
                JOIN ledger_transactions t ON e.transaction_id = t.id
                WHERE t.idempotency_key = ?
                """,
                Integer.class,
                idempotencyKey
        );
        Integer outboxCount = jdbcTemplate.queryForObject(
                """
                SELECT COUNT(*) FROM outbox_events o
                JOIN ledger_transactions t ON o.aggregate_id = t.id
                WHERE t.idempotency_key = ?
                """,
                Integer.class,
                idempotencyKey
        );

        assertThat(txCount).isEqualTo(1);
        assertThat(entryCount).isEqualTo(2);
        assertThat(outboxCount).isEqualTo(1);
    }

    @Test
    void proof2_fiveHundredConcurrentRandomTransfersConserveExactTotalBalanceAndExposePrometheusMetrics() throws Exception {
        int totalTransfers = 500;
        int workerThreads = 40;

        long initialTotalSum = accountRepository.findAll().stream()
                .mapToLong(Account::getBalanceMinor)
                .sum();
        assertThat(initialTotalSum).isEqualTo(11_100_000L);

        Random random = new Random(42L);
        List<TransferCommand> commands = new ArrayList<>(totalTransfers);
        for (int i = 0; i < totalTransfers; i++) {
            int fromIdx = random.nextInt(ALL_ACCOUNTS.size());
            int toIdx = random.nextInt(ALL_ACCOUNTS.size() - 1);
            if (toIdx >= fromIdx) {
                toIdx++;
            }
            long amount = 100L + random.nextInt(1_901); // 100..2000 inclusive
            commands.add(new TransferCommand(
                    "proof-rand-" + i + "-" + UUID.randomUUID(),
                    new TransferRequest(
                            ALL_ACCOUNTS.get(fromIdx),
                            ALL_ACCOUNTS.get(toIdx),
                            amount,
                            "INR",
                            "Random transfer #" + i
                    )
            ));
        }

        ExecutorService pool = Executors.newFixedThreadPool(workerThreads);
        CountDownLatch start = new CountDownLatch(1);
        AtomicInteger postedCount = new AtomicInteger();
        AtomicInteger insufficientCount = new AtomicInteger();
        List<Future<ResponseEntity<JsonNode>>> futures = new ArrayList<>(totalTransfers);

        long startedAt = System.nanoTime();
        try {
            for (TransferCommand command : commands) {
                futures.add(pool.submit(() -> {
                    start.await();
                    return postTransfer(command.idempotencyKey(), command.request());
                }));
            }

            start.countDown();

            for (Future<ResponseEntity<JsonNode>> future : futures) {
                ResponseEntity<JsonNode> resp = future.get(60, TimeUnit.SECONDS);
                int status = resp.getStatusCode().value();
                assertThat(status)
                        .as("Expected zero deadlocks and zero 500 errors during 500 random transfers")
                        .isIn(HttpStatus.OK.value(), HttpStatus.UNPROCESSABLE_ENTITY.value());

                if (status == HttpStatus.OK.value()) {
                    postedCount.incrementAndGet();
                } else {
                    insufficientCount.incrementAndGet();
                }
            }
        } finally {
            pool.shutdownNow();
            pool.awaitTermination(10, TimeUnit.SECONDS);
        }

        long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
        System.out.printf("PROOF 2 (500 concurrent random transfers): posted=%d, rejected422=%d, elapsed=%dms%n",
                postedCount.get(), insufficientCount.get(), elapsedMs);

        List<Account> finalAccounts = accountRepository.findAll();
        assertThat(finalAccounts).allSatisfy(acc -> assertThat(acc.getBalanceMinor()).isGreaterThanOrEqualTo(0L));

        long finalTotalSum = finalAccounts.stream()
                .mapToLong(Account::getBalanceMinor)
                .sum();
        assertThat(finalTotalSum).isEqualTo(initialTotalSum);

        Long totalDebits = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(amount_minor), 0) FROM ledger_entries WHERE direction = 'DEBIT'",
                Long.class
        );
        Long totalCredits = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(amount_minor), 0) FROM ledger_entries WHERE direction = 'CREDIT'",
                Long.class
        );
        assertThat(totalDebits).isEqualTo(totalCredits);

        Integer txCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM ledger_transactions", Integer.class);
        Integer entryCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM ledger_entries", Integer.class);
        Integer outboxCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM outbox_events", Integer.class);

        assertThat(txCount).isEqualTo(postedCount.get());
        assertThat(entryCount).isEqualTo(postedCount.get() * 2);
        assertThat(outboxCount).isEqualTo(postedCount.get());

        // Verify custom Prometheus metrics are exposed cleanly at /actuator/prometheus
        ResponseEntity<String> promResponse = restTemplate.getForEntity("/actuator/prometheus", String.class);
        assertThat(promResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        String body = promResponse.getBody();
        assertThat(body)
                .contains("paycore_transfers_total")
                .contains("status=\"posted\"")
                .contains("status=\"idempotent_replay\"")
                .contains("status=\"conflict\"")
                .contains("status=\"failed\"")
                .contains("paycore_transfers_latency_seconds")
                .contains("paycore_outbox_published_total")
                .contains("paycore_outbox_pending_gauge");
    }

    private ResponseEntity<JsonNode> postTransfer(String idempotencyKey, TransferRequest request) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("Idempotency-Key", idempotencyKey);
        return restTemplate.postForEntity("/api/v1/transfers", new HttpEntity<>(request, headers), JsonNode.class);
    }

    private record TransferCommand(String idempotencyKey, TransferRequest request) {
    }
}
