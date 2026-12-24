package com.paycore.ledger.repository;

import com.paycore.ledger.domain.Account;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Spring Data repository for {@link Account} entities with deterministic deadlock-free row locking.
 */
public interface AccountRepository extends JpaRepository<Account, UUID> {

    Optional<Account> findByAccountCode(String accountCode);

    List<Account> findAllByOrderByAccountCodeAsc();

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT a FROM Account a WHERE a.id IN :ids ORDER BY a.id ASC")
    List<Account> findAllByIdInForUpdateOrdered(@Param("ids") List<UUID> ids);
}
