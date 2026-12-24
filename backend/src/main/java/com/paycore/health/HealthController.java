package com.paycore.health;

import org.springframework.data.redis.connection.RedisConnection;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Instant;

/**
 * Exposes live infrastructure readiness checks for PostgreSQL and Redis.
 */
@RestController
@RequestMapping("/api/v1")
public class HealthController {

    private static final String UP = "UP";
    private static final String DOWN = "DOWN";

    private final DataSource dataSource;
    private final RedisConnectionFactory redisConnectionFactory;

    public HealthController(DataSource dataSource, RedisConnectionFactory redisConnectionFactory) {
        this.dataSource = dataSource;
        this.redisConnectionFactory = redisConnectionFactory;
    }

    /**
     * Checks live connectivity to PostgreSQL and Redis.
     *
     * @return 200 OK when all backing stores are reachable, 503 Service Unavailable otherwise
     */
    @GetMapping("/health")
    public ResponseEntity<HealthResponse> health() {
        String postgres = checkPostgres();
        String redis = checkRedis();
        boolean allUp = UP.equals(postgres) && UP.equals(redis);

        HealthResponse body = new HealthResponse(
                allUp ? UP : DOWN,
                postgres,
                redis,
                Instant.now().toString()
        );
        return ResponseEntity.status(allUp ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE).body(body);
    }

    private String checkPostgres() {
        try (Connection connection = dataSource.getConnection();
             Statement statement = connection.createStatement()) {
            statement.setQueryTimeout(2);
            statement.execute("SELECT 1");
            return UP;
        } catch (Exception ex) {
            return DOWN;
        }
    }

    private String checkRedis() {
        try (RedisConnection connection = redisConnectionFactory.getConnection()) {
            String pong = connection.ping();
            return "PONG".equalsIgnoreCase(pong) ? UP : DOWN;
        } catch (Exception ex) {
            return DOWN;
        }
    }

    public record HealthResponse(String status, String postgres, String redis, String timestamp) {
    }
}
