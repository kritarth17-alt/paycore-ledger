package com.paycore.ledger.api;

import com.paycore.ledger.domain.Account;
import com.paycore.ledger.repository.AccountRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Exposes read-only endpoints to inspect seeded and live ledger account balances.
 */
@RestController
@RequestMapping("/api/v1/accounts")
public class AccountController {

    private final AccountRepository accountRepository;

    public AccountController(AccountRepository accountRepository) {
        this.accountRepository = accountRepository;
    }

    /**
     * Lists all ledger accounts ordered by account code.
     *
     * @return all accounts with integer minor-unit balances
     */
    @GetMapping
    @Transactional(readOnly = true)
    public List<AccountResponse> listAccounts() {
        return accountRepository.findAllByOrderByAccountCodeAsc().stream()
                .map(AccountResponse::from)
                .toList();
    }

    public record AccountResponse(
            UUID id,
            String accountCode,
            String ownerName,
            String currency,
            Long balanceMinor,
            Long version,
            Instant createdAt,
            Instant updatedAt
    ) {
        static AccountResponse from(Account account) {
            return new AccountResponse(
                    account.getId(),
                    account.getAccountCode(),
                    account.getOwnerName(),
                    account.getCurrency(),
                    account.getBalanceMinor(),
                    account.getVersion(),
                    account.getCreatedAt(),
                    account.getUpdatedAt()
            );
        }
    }
}
