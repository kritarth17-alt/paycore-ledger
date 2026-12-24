# PayCore k6 Load Tests

Load-testing scripts for verifying idempotency under contention and sustained double-entry transfer latency.

## Prerequisites

Start the infrastructure and backend first:

```powershell
# From the repository root
docker compose up -d

# In another terminal, start Spring Boot (optionally raise/disable rate limit for raw throughput)
cd backend
$env:RATE_LIMIT_ENABLED="false"
.\mvnw.cmd spring-boot:run
```

> Leave `RATE_LIMIT_ENABLED="true"` when you want to observe `429 Too Many Requests` and the `paycore_ratelimit_blocked_total` counter in Grafana.

## 1. Idempotency Storm (200 Concurrent Duplicate Retries)

Fires 200 concurrent requests carrying the **exact same `Idempotency-Key`** and verifies zero `5xx` errors, only `200 OK` / `409 Conflict` responses, and strictly **1** ledger transaction row.

**Using local `k6`:**
```powershell
k6 run load-tests/idempotency-storm.js
```

**Using Docker (`grafana/k6`):**
```powershell
Get-Content load-tests/idempotency-storm.js | docker run --rm -i -e BASE_URL=http://host.docker.internal:8080 grafana/k6 run -
```

## 2. Sustained Concurrent Transfers

Ramps up to 40 concurrent virtual users transferring random amounts (`100–2000` minor units) across the 5 seeded accounts. Enforces `p(95) < 250ms` and `0%` `5xx` responses.

**Using local `k6`:**
```powershell
k6 run load-tests/concurrent-transfers.js
```

**Using Docker (`grafana/k6`):**
```powershell
Get-Content load-tests/concurrent-transfers.js | docker run --rm -i -e BASE_URL=http://host.docker.internal:8080 grafana/k6 run -
```

## Live Observability

While the tests run, open:
- **Grafana**: http://localhost:3001 (default `admin` / `admin`, anonymous viewer enabled)
- **Prometheus**: http://localhost:9090
- **Redpanda Console**: http://localhost:8081
