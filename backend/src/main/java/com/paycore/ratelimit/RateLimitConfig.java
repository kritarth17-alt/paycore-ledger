package com.paycore.ratelimit;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.List;

/**
 * Registers the Redis Lua sliding-window rate limiter on {@code POST /api/v1/transfers}.
 * Skips interceptor registration cleanly in web-slice tests where Redis or MeterRegistry are absent.
 */
@Configuration
@EnableConfigurationProperties(RateLimitProperties.class)
public class RateLimitConfig implements WebMvcConfigurer {

    private final ObjectProvider<StringRedisTemplate> redisTemplateProvider;
    private final ObjectProvider<MeterRegistry> meterRegistryProvider;
    private final RateLimitProperties properties;
    private final ObjectMapper objectMapper;

    public RateLimitConfig(
            ObjectProvider<StringRedisTemplate> redisTemplateProvider,
            ObjectProvider<MeterRegistry> meterRegistryProvider,
            RateLimitProperties properties,
            ObjectMapper objectMapper
    ) {
        this.redisTemplateProvider = redisTemplateProvider;
        this.meterRegistryProvider = meterRegistryProvider;
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    @Bean
    public RedisScript<List> slidingWindowRateLimitScript() {
        DefaultRedisScript<List> script = new DefaultRedisScript<>();
        script.setLocation(new ClassPathResource("scripts/sliding_window_rate_limit.lua"));
        script.setResultType(List.class);
        return script;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        StringRedisTemplate redisTemplate = redisTemplateProvider.getIfAvailable();
        MeterRegistry meterRegistry = meterRegistryProvider.getIfAvailable();
        if (redisTemplate == null || meterRegistry == null) {
            return;
        }

        SlidingWindowRateLimiter limiter = new SlidingWindowRateLimiter(
                redisTemplate,
                slidingWindowRateLimitScript(),
                properties,
                meterRegistry
        );
        registry.addInterceptor(new RateLimitInterceptor(limiter, properties, objectMapper))
                .addPathPatterns("/api/v1/transfers");
    }
}
