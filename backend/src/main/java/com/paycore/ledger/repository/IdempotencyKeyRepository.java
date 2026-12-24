package com.paycore.ledger.repository;

import com.paycore.ledger.domain.IdempotencyKey;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Spring Data repository for {@link IdempotencyKey} records.
 */
public interface IdempotencyKeyRepository extends JpaRepository<IdempotencyKey, String> {

    @Modifying
    @Query(value = """
            INSERT INTO idempotency_keys (idempotency_key, request_hash, status, created_at, updated_at)
            VALUES (:key, :hash, 'IN_PROGRESS', NOW(), NOW())
            ON CONFLICT (idempotency_key) DO NOTHING
            """, nativeQuery = true)
    int tryInsertInProgress(@Param("key") String key, @Param("hash") String hash);
}
