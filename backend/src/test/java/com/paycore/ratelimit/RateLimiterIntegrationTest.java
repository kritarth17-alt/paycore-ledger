package com.paycore.ratelimit;

import com.fasterxml.jackson.databind.JsonNode;
import com.paycore.ledger.api.dto.TransferRequest;
import io.micrometer.core.instrument.MeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
                "paycore.ratelimit.enabled=true",
                "paycore.ratelimit.max-requests=3",
                "paycore.ratelimit.window-seconds=10",
                "paycore.outbox.enabled=false"
        }
)
@Testcontainers
class RateLimiterIntegrationTest {

    private static final UUID ALICE_ID = UUID.fromString("00000000-0000-4000-8000-000000000002");
    private static final UUID BOB_ID = UUID.fromString("00000000-0000-4000-8000-000000000003");

    @Container
    @ServiceConnection
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @Container
    static final GenericContainer<?> redis = new GenericContainer<>("redis:7-alpine").withExposedPorts(6379);

    @DynamicPropertySource
    static void redisProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.data.redis.host", redis::getHost);
        registry.add("spring.data.redis.port", () -> redis.getMappedPort(6379));
    }

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private MeterRegistry meterRegistry;

    @MockitoSpyBean
    private StringRedisTemplate redisTemplate;

    @BeforeEach
    void resetState() {
        reset(redisTemplate);
        jdbcTemplate.execute("TRUNCATE TABLE outbox_events, ledger_entries, ledger_transactions, idempotency_keys");
        jdbcTemplate.update("UPDATE accounts SET balance_minor = 500000, version = 0 WHERE id = ?", ALICE_ID);
        jdbcTemplate.update("UPDATE accounts SET balance_minor = 300000, version = 0 WHERE id = ?", BOB_ID);
    }

    @Test
    void enforcesSlidingWindowLimitAndSetsStandardRateLimitHeaders() {
        String clientId = "client-limit-" + UUID.randomUUID();

        for (int i = 0; i < 3; i++) {
            ResponseEntity<JsonNode> ok = postTransfer(clientId, "idem-rl-ok-" + i + "-" + UUID.randomUUID());
            assertThat(ok.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(ok.getHeaders().getFirst("X-RateLimit-Limit")).isEqualTo("3");
            assertThat(ok.getHeaders().getFirst("X-RateLimit-Remaining")).isEqualTo(String.valueOf(2 - i));
            assertThat(ok.getHeaders().getFirst("Retry-After")).isNull();
        }

        ResponseEntity<JsonNode> blocked = postTransfer(clientId, "idem-rl-blocked-" + UUID.randomUUID());
        assertThat(blocked.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(blocked.getHeaders().getFirst("X-RateLimit-Limit")).isEqualTo("3");
        assertThat(blocked.getHeaders().getFirst("X-RateLimit-Remaining")).isEqualTo("0");
        assertThat(blocked.getHeaders().getFirst("Retry-After")).isNotNull();
        assertThat(Long.parseLong(blocked.getHeaders().getFirst("Retry-After"))).isGreaterThanOrEqualTo(1L);

        JsonNode errorBody = blocked.getBody();
        assertThat(errorBody).isNotNull();
        assertThat(errorBody.get("error").asText()).isEqualTo("RATE_LIMIT_EXCEEDED");
        assertThat(errorBody.get("message").asText()).isNotBlank();
        assertThat(errorBody.get("timestamp").asText()).isNotBlank();

        // A different client ID must have its own independent sliding window
        ResponseEntity<JsonNode> otherClient = postTransfer("other-" + UUID.randomUUID(), "idem-rl-other-" + UUID.randomUUID());
        assertThat(otherClient.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(otherClient.getHeaders().getFirst("X-RateLimit-Remaining")).isEqualTo("2");
    }

    @Test
    void failsOpenAndIncrementsErrorMetricWhenRedisIsUnavailable() {
        double errorsBefore = meterRegistry.counter(SlidingWindowRateLimiter.REDIS_ERRORS_METRIC).count();

        doThrow(new RedisConnectionFailureException("Simulated Redis outage"))
                .when(redisTemplate)
                .execute(any(RedisScript.class), anyList(), any(), any(), any(), any());

        try {
            ResponseEntity<JsonNode> response = postTransfer(
                    "client-failopen-" + UUID.randomUUID(),
                    "idem-rl-failopen-" + UUID.randomUUID()
            );

            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(response.getBody()).isNotNull();
            assertThat(response.getBody().get("status").asText()).isEqualTo("POSTED");

            double errorsAfter = meterRegistry.counter(SlidingWindowRateLimiter.REDIS_ERRORS_METRIC).count();
            assertThat(errorsAfter).isEqualTo(errorsBefore + 1.0);
        } finally {
            reset(redisTemplate);
        }
    }

    private ResponseEntity<JsonNode> postTransfer(String clientId, String idempotencyKey) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("Idempotency-Key", idempotencyKey);
        headers.set("X-Client-Id", clientId);

        TransferRequest request = new TransferRequest(ALICE_ID, BOB_ID, 1_000L, "INR", "Rate limit test");
        return restTemplate.postForEntity("/api/v1/transfers", new HttpEntity<>(request, headers), JsonNode.class);
    }
}
