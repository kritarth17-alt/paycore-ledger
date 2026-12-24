package com.paycore.ratelimit;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuration settings for the Redis sliding-window rate limiter.
 */
@ConfigurationProperties(prefix = "paycore.ratelimit")
public record RateLimitProperties(
        boolean enabled,
        int maxRequests,
        int windowSeconds
) {
    public RateLimitProperties {
        if (maxRequests <= 0) {
            maxRequests = 100;
        }
        if (windowSeconds <= 0) {
            windowSeconds = 60;
        }
    }
}
