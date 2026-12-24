package com.paycore.ratelimit;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.paycore.common.ApiError;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.servlet.HandlerInterceptor;

import java.io.IOException;

/**
 * Protects {@code POST /api/v1/transfers} with the Redis sliding-window rate limiter.
 */
public class RateLimitInterceptor implements HandlerInterceptor {

    public static final String HEADER_CLIENT_ID = "X-Client-Id";
    public static final String HEADER_LIMIT = "X-RateLimit-Limit";
    public static final String HEADER_REMAINING = "X-RateLimit-Remaining";
    public static final String HEADER_RETRY_AFTER = "Retry-After";

    private static final int MAX_CLIENT_ID_LENGTH = 128;

    private final SlidingWindowRateLimiter rateLimiter;
    private final RateLimitProperties properties;
    private final ObjectMapper objectMapper;

    public RateLimitInterceptor(
            SlidingWindowRateLimiter rateLimiter,
            RateLimitProperties properties,
            ObjectMapper objectMapper
    ) {
        this.rateLimiter = rateLimiter;
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws IOException {
        if (!properties.enabled() || !HttpMethod.POST.matches(request.getMethod())) {
            return true;
        }

        String clientId = resolveClientId(request);
        SlidingWindowRateLimiter.RateLimitDecision decision = rateLimiter.check(clientId);

        response.setHeader(HEADER_LIMIT, String.valueOf(decision.limit()));
        response.setHeader(HEADER_REMAINING, String.valueOf(decision.remaining()));

        if (!decision.allowed()) {
            long retryAfter = Math.max(1L, decision.retryAfterSeconds());
            response.setHeader(HEADER_RETRY_AFTER, String.valueOf(retryAfter));
            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);

            ApiError error = ApiError.of(
                    "RATE_LIMIT_EXCEEDED",
                    "Rate limit exceeded. Try again in " + retryAfter + " seconds."
            );
            objectMapper.writeValue(response.getWriter(), error);
            return false;
        }

        return true;
    }

    private static String resolveClientId(HttpServletRequest request) {
        String header = request.getHeader(HEADER_CLIENT_ID);
        String raw = (header != null && !header.isBlank()) ? header.trim() : request.getRemoteAddr();
        if (raw == null || raw.isBlank()) {
            return "unknown";
        }
        return raw.length() > MAX_CLIENT_ID_LENGTH ? raw.substring(0, MAX_CLIENT_ID_LENGTH) : raw;
    }
}
