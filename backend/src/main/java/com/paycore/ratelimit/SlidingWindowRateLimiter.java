package com.paycore.ratelimit;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Atomic Redis sliding-window rate limiter backed by a Lua script with fail-open semantics.
 */
public class SlidingWindowRateLimiter {

    public static final String REDIS_ERRORS_METRIC = "paycore.ratelimit.redis.errors";
    public static final String BLOCKED_METRIC = "paycore.ratelimit.blocked";
    private static final String KEY_PREFIX = "paycore:ratelimit:";

    private static final Logger log = LoggerFactory.getLogger(SlidingWindowRateLimiter.class);

    private final StringRedisTemplate redisTemplate;
    private final RedisScript<List> rateLimitScript;
    private final RateLimitProperties properties;
    private final Counter redisErrorCounter;
    private final Counter blockedCounter;

    public SlidingWindowRateLimiter(
            StringRedisTemplate redisTemplate,
            RedisScript<List> rateLimitScript,
            RateLimitProperties properties,
            MeterRegistry meterRegistry
    ) {
        this.redisTemplate = redisTemplate;
        this.rateLimitScript = rateLimitScript;
        this.properties = properties;
        this.redisErrorCounter = Counter.builder(REDIS_ERRORS_METRIC)
                .description("Number of Redis errors encountered by the rate limiter (fail-open events)")
                .register(meterRegistry);
        this.blockedCounter = Counter.builder(BLOCKED_METRIC)
                .description("Number of requests blocked with HTTP 429 by the rate limiter")
                .register(meterRegistry);
    }

    /**
     * Evaluates whether a request from {@code clientId} is permitted under the sliding window.
     * On Redis errors, increments {@value #REDIS_ERRORS_METRIC} and fails open.
     */
    @SuppressWarnings("unchecked")
    public RateLimitDecision check(String clientId) {
        int limit = properties.maxRequests();
        long nowMs = Instant.now().toEpochMilli();
        long windowMs = properties.windowSeconds() * 1000L;
        String key = KEY_PREFIX + clientId;
        String memberId = nowMs + ":" + UUID.randomUUID();

        try {
            List<Object> result = redisTemplate.execute(
                    rateLimitScript,
                    List.of(key),
                    String.valueOf(nowMs),
                    String.valueOf(windowMs),
                    String.valueOf(limit),
                    memberId
            );

            if (result == null || result.size() < 3) {
                log.warn("Unexpected empty response from Redis rate limit script for client '{}'; failing open", clientId);
                redisErrorCounter.increment();
                return RateLimitDecision.failOpen(limit);
            }

            boolean allowed = toLong(result.get(0)) == 1L;
            long remaining = Math.max(0L, toLong(result.get(1)));
            long retryAfterSeconds = Math.max(0L, toLong(result.get(2)));
            if (!allowed) {
                blockedCounter.increment();
            }
            return new RateLimitDecision(allowed, limit, remaining, retryAfterSeconds);
        } catch (Exception ex) {
            log.warn("Redis unavailable during rate limit check for client '{}'; failing open: {}", clientId, ex.getMessage());
            redisErrorCounter.increment();
            return RateLimitDecision.failOpen(limit);
        }
    }

    private static long toLong(Object value) {
        if (value instanceof Number number) {
            return number.longValue();
        }
        return Long.parseLong(String.valueOf(value));
    }

    public record RateLimitDecision(boolean allowed, int limit, long remaining, long retryAfterSeconds) {
        public static RateLimitDecision failOpen(int limit) {
            return new RateLimitDecision(true, limit, limit, 0L);
        }
    }
}
