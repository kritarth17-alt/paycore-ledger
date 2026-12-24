import http from 'k6/http';
import { check } from 'k6';
import { Rate } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';

const ACCOUNTS = [
  '00000000-0000-4000-8000-000000000001', // ACC-TREASURY
  '00000000-0000-4000-8000-000000000002', // ACC-ALICE
  '00000000-0000-4000-8000-000000000003', // ACC-BOB
  '00000000-0000-4000-8000-000000000004', // ACC-CHARLIE
  '00000000-0000-4000-8000-000000000005', // ACC-MERCHANT
];

const serverErrors = new Rate('paycore_5xx_rate');

export const options = {
  scenarios: {
    sustained_transfers: {
      executor: 'ramping-vus',
      startVUs: 5,
      stages: [
        { duration: '10s', target: 25 },
        { duration: '20s', target: 40 },
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '5s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<250'],
    paycore_5xx_rate: ['rate==0'],
  },
};

export default function () {
  const fromIdx = Math.floor(Math.random() * ACCOUNTS.length);
  let toIdx = Math.floor(Math.random() * (ACCOUNTS.length - 1));
  if (toIdx >= fromIdx) {
    toIdx += 1;
  }

  const amountMinor = 100 + Math.floor(Math.random() * 1901);
  const idempotencyKey = `k6-tx-${__VU}-${__ITER}-${Date.now()}`;

  const payload = JSON.stringify({
    fromAccountId: ACCOUNTS[fromIdx],
    toAccountId: ACCOUNTS[toIdx],
    amountMinor,
    currency: 'INR',
    description: `k6 load test VU=${__VU} ITER=${__ITER}`,
  });

  const res = http.post(`${BASE_URL}/api/v1/transfers`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
      'X-Client-Id': `k6-vu-${__VU}`,
    },
  });

  serverErrors.add(res.status >= 500);

  check(res, {
    'no 5xx errors': (r) => r.status < 500,
    'expected status (200, 422, or 429)': (r) =>
      r.status === 200 || r.status === 422 || r.status === 429,
  });
}
