// k6 load test: enough traffic through the web tier to push the API pods past
// the HPA's 70% CPU target, with pass/fail thresholds on errors and latency.
//
//   scripts/load-test.sh                      # runs this in the grafana/k6 image
//   k6 run -e BASE_URL=http://localhost:30080 scripts/load-test.js
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:30080';

export const options = {
  scenarios: {
    ramp: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 20 },
        { duration: '3m', target: 40 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
    checks: ['rate>0.99'],
  },
};

export default function () {
  const books = http.get(`${BASE_URL}/api/books`, { tags: { name: 'GET /api/books' } });
  check(books, { 'books 200': (r) => r.status === 200 });

  const orders = http.get(`${BASE_URL}/api/orders`, { tags: { name: 'GET /api/orders' } });
  check(orders, { 'orders 200': (r) => r.status === 200 });

  sleep(0.2);
}
