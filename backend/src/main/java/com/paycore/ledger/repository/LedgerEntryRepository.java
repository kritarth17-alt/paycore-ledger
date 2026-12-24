package com.paycore.ledger.repository;

import com.paycore.ledger.domain.LedgerEntry;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

/**
 * Spring Data repository for immutable {@link LedgerEntry} rows.
 */
public interface LedgerEntryRepository extends JpaRepository<LedgerEntry, UUID> {

    List<LedgerEntry> findByTransactionIdOrderByCreatedAtAsc(UUID transactionId);

    List<LedgerEntry> findByAccountIdOrderByCreatedAtDesc(UUID accountId);

    @Query("""
            SELECT e FROM LedgerEntry e
            JOIN FETCH e.account
            WHERE e.transaction.id IN :transactionIds
            ORDER BY e.createdAt ASC, e.direction ASC
            """)
    List<LedgerEntry> findByTransactionIdInWithAccount(@Param("transactionIds") List<UUID> transactionIds);
}
