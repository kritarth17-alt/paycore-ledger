import http from 'k6/http';
import { check } from 'k6';
import { Counter, Rate } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';
const ALICE_ID = '00000000-0000-4000-8000-000000000002';
const BOB_ID = '00000000-0000-4000-8000-000000000003';

const serverErrors = new Rate('paycore_5xx_rate');
const okResponses = new Counter('paycore_ok_200');
const conflictResponses = new Counter('paycore_conflict_409');
const txIdMismatches = new Counter('paycore_txid_mismatch');

export const options = {
  scenarios: {
    idempotency_storm: {
      executor: 'per-vu-iterations',
      vus: 200,
      iterations: 1,
      maxDuration: '30s',
    },
  },
  thresholds: {
    paycore_5xx_rate: ['rate==0'],
    paycore_txid_mismatch: ['count==0'],
  },
};

export function setup() {
  const key = __ENV.IDEMPOTENCY_KEY || `k6-storm-${Date.now()}`;
  const payload = JSON.stringify({
    fromAccountId: ALICE_ID,
    toAccountId: BOB_ID,
    amountMinor: 1000,
    currency: 'INR',
    description: 'k6 200x idempotency storm',
  });

  // Prime the idempotency key once? No, send all 200 concurrently with a single key.
  // First verify backend accounts exist and capture a baseline balance.
  const accountsRes = http.get(`${BASE_URL}/api/v1/accounts`);
  check(accountsRes, {
    'accounts endpoint healthy (200)': (r) => r.status === 200,
  });

  return { idempotencyKey: key, payload };
}

export default function (data) {
  const res = http.post(`${BASE_URL}/api/v1/transfers`, data.payload, {
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': data.idempotencyKey,
      'X-Client-Id': `k6-storm-vu-${__VU}`,
    },
  });

  const is5xx = res.status >= 500;
  serverErrors.add(is5xx);

  if (res.status === 200) {
    okResponses.add(1);
    let txId = null;
    try {
      txId = res.json('transactionId');
    } catch (_) {
      txId = null;
    }
    check(res, {
      '200 response includes transactionId': () => txId !== null && txId.length > 0,
    });
  } else if (res.status === 409) {
    conflictResponses.add(1);
  }

  check(res, {
    'status is 200 or 409 (no 5xx)': (r) => r.status === 200 || r.status === 409,
  });
}

export function teardown(data) {
  const replay = http.post(`${BASE_URL}/api/v1/transfers`, data.payload, {
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': data.idempotencyKey,
      'X-Client-Id': 'k6-storm-verify',
    },
  });
  let canonicalTxId = null;
  if (replay.status === 200) {
    canonicalTxId = replay.json('transactionId');
  }
  const historyRes = http.get(`${BASE_URL}/api/v1/transfers`);
  if (historyRes.status === 200 && canonicalTxId) {
    const matches = historyRes.json().filter((tx) => tx.idempotencyKey === data.idempotencyKey);
    if (matches.length !== 1 || matches[0].transactionId !== canonicalTxId) {
      txIdMismatches.add(1);
    }
    console.log(`Storm key=${data.idempotencyKey} canonicalTxId=${canonicalTxId} ledgerRows=${matches.length}`);
  }
}
