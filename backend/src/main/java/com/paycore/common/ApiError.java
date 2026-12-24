package com.paycore.common;

import java.time.Instant;

/**
 * Standard structured JSON error response returned by PayCore REST endpoints.
 */
public record ApiError(String error, String message, Instant timestamp) {

    public static ApiError of(String error, String message) {
        return new ApiError(error, message, Instant.now());
    }
}
