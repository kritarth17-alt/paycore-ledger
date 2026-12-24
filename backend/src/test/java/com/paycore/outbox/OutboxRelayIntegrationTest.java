package com.paycore.outbox;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.paycore.ledger.api.dto.TransferRequest;
import com.paycore.ledger.domain.OutboxEvent;
import com.paycore.ledger.domain.OutboxStatus;
import com.paycore.ledger.repository.OutboxEventRepository;
import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.ConsumerRecords;
import org.apache.kafka.common.serialization.StringDeserializer;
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
import org.springframework.kafka.core.DefaultKafkaConsumerFactory;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.redpanda.RedpandaContainer;

import java.time.Duration;
import java.time.Instant;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
                "paycore.ratelimit.enabled=false",
                "paycore.outbox.enabled=true",
                "paycore.outbox.poll-interval-ms=200",
                "paycore.outbox.topic=paycore.transfers.v1"
        }
)
@Testcontainers
class OutboxRelayIntegrationTest {

    private static final String TOPIC = "paycore.transfers.v1";
    private static final UUID ALICE_ID = UUID.fromString("00000000-0000-4000-8000-000000000002");
    private static final UUID BOB_ID = UUID.fromString("00000000-0000-4000-8000-000000000003");

    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Container
    static final RedpandaContainer redpanda = new RedpandaContainer("redpandadata/redpanda:latest");

    @DynamicPropertySource
    static void kafkaProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.kafka.bootstrap-servers", redpanda::getBootstrapServers);
    }

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private OutboxEventRepository outboxEventRepository;

    @Autowired
    private ObjectMapper objectMapper;

    @BeforeEach
    void resetLedgerState() {
        jdbcTemplate.execute("TRUNCATE TABLE outbox_events, ledger_entries, ledger_transactions, idempotency_keys");
        jdbcTemplate.update("UPDATE accounts SET balance_minor = 500000, version = 0 WHERE id = ?", ALICE_ID);
        jdbcTemplate.update("UPDATE accounts SET balance_minor = 300000, version = 0 WHERE id = ?", BOB_ID);
    }

    @Test
    void relaysPendingOutboxEventToRedpandaAndMarksRowPublished() throws Exception {
        String idempotencyKey = "idem-outbox-" + UUID.randomUUID();
        TransferRequest request = new TransferRequest(ALICE_ID, BOB_ID, 12_500L, "INR", "Outbox relay test");

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("Idempotency-Key", idempotencyKey);

        ResponseEntity<JsonNode> transferResponse = restTemplate.postForEntity(
                "/api/v1/transfers",
                new HttpEntity<>(request, headers),
                JsonNode.class
        );
        assertThat(transferResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        UUID transactionId = UUID.fromString(transferResponse.getBody().get("transactionId").asText());

        // Wait for the scheduled OutboxRelayService to publish the row to Redpanda
        OutboxEvent publishedEvent = waitForPublishedEvent(transactionId, Duration.ofSeconds(15));
        assertThat(publishedEvent.getStatus()).isEqualTo(OutboxStatus.PUBLISHED);
        assertThat(publishedEvent.getPublishedAt()).isNotNull();
        assertThat(publishedEvent.getRetryCount()).isZero();

        // Verify GET /api/v1/outbox reflects counts and event fields accurately
        ResponseEntity<JsonNode> overviewResponse = restTemplate.getForEntity("/api/v1/outbox", JsonNode.class);
        assertThat(overviewResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode overview = overviewResponse.getBody();
        assertThat(overview.get("counts").get("pending").asLong()).isZero();
        assertThat(overview.get("counts").get("published").asLong()).isEqualTo(1L);
        assertThat(overview.get("counts").get("failed").asLong()).isZero();
        assertThat(overview.get("events")).hasSize(1);
        assertThat(overview.get("events").get(0).get("aggregateId").asText()).isEqualTo(transactionId.toString());
        assertThat(overview.get("events").get(0).get("status").asText()).isEqualTo("PUBLISHED");
        assertThat(overview.get("events").get(0).get("publishedAt").asText()).isNotBlank();

        // Consume directly from paycore.transfers.v1 on Redpanda and verify key + payload
        ConsumerRecord<String, String> record = consumeRecordForKey(transactionId.toString(), Duration.ofSeconds(15));
        assertThat(record).isNotNull();
        assertThat(record.key()).isEqualTo(transactionId.toString());

        JsonNode eventPayload = objectMapper.readTree(record.value());
        assertThat(eventPayload.get("transactionId").asText()).isEqualTo(transactionId.toString());
        assertThat(eventPayload.get("amountMinor").asLong()).isEqualTo(12_500L);
        assertThat(eventPayload.get("status").asText()).isEqualTo("POSTED");
    }

    private OutboxEvent waitForPublishedEvent(UUID aggregateId, Duration timeout) throws InterruptedException {
        Instant deadline = Instant.now().plus(timeout);
        while (Instant.now().isBefore(deadline)) {
            for (OutboxEvent event : outboxEventRepository.findAll()) {
                if (event.getAggregateId().equals(aggregateId) && event.getStatus() == OutboxStatus.PUBLISHED) {
                    return event;
                }
            }
            Thread.sleep(150);
        }
        throw new AssertionError("Timed out waiting for outbox event to reach PUBLISHED for transaction " + aggregateId);
    }

    private ConsumerRecord<String, String> consumeRecordForKey(String expectedKey, Duration timeout) {
        Map<String, Object> props = new HashMap<>();
        props.put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, redpanda.getBootstrapServers());
        props.put(ConsumerConfig.GROUP_ID_CONFIG, "paycore-outbox-test-" + UUID.randomUUID());
        props.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        props.put(ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, "false");
        props.put(ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        props.put(ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);

        try (Consumer<String, String> consumer = new DefaultKafkaConsumerFactory<String, String>(props).createConsumer()) {
            consumer.subscribe(Collections.singletonList(TOPIC));
            Instant deadline = Instant.now().plus(timeout);
            while (Instant.now().isBefore(deadline)) {
                ConsumerRecords<String, String> records = consumer.poll(Duration.ofMillis(500));
                for (ConsumerRecord<String, String> record : records) {
                    if (expectedKey.equals(record.key())) {
                        return record;
                    }
                }
            }
            return null;
        }
    }
}
