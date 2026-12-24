package com.paycore.ledger.repository;

import com.paycore.ledger.domain.LedgerTransaction;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Spring Data repository for {@link LedgerTransaction} entities.
 */
public interface LedgerTransactionRepository extends JpaRepository<LedgerTransaction, UUID> {

    Optional<LedgerTransaction> findByIdempotencyKey(String idempotencyKey);

    List<LedgerTransaction> findTop50ByOrderByCreatedAtDesc();
}
