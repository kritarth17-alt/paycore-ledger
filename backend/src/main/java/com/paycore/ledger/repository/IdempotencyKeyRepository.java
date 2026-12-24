package com.paycore.ledger.repository;

import com.paycore.ledger.domain.IdempotencyKey;
import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Spring Data repository for {@link IdempotencyKey} records.
 */
public interface IdempotencyKeyRepository extends JpaRepository<IdempotencyKey, String> {
}
