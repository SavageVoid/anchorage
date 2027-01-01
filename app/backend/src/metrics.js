import client from 'prom-client';

// Metrics contract of the platform (the dashboard and alert rules depend on it):
//   http_requests_total{method, route, status_code}   counter
//   http_request_duration_seconds{method, route}       histogram
//   app_info{version}                                  gauge, always 1
export function createMetrics({ version }) {
  const registry = new client.Registry();
  client.collectDefaultMetrics({ register: registry });

  const requests = new client.Counter({
    name: 'http_requests_total',
    help: 'HTTP requests handled, by method, route and status code',
    labelNames: ['method', 'route', 'status_code'],
    registers: [registry],
  });

  const duration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request latency in seconds',
    labelNames: ['method', 'route'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
    registers: [registry],
  });

  new client.Gauge({
    name: 'app_info',
    help: 'Build information, value is always 1',
    labelNames: ['version'],
    registers: [registry],
  }).set({ version }, 1);

  function middleware(req, res, next) {
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      // Label with the route *pattern* ("/api/books"), never the raw URL.
      // Unmatched paths (scanners, typos) share one label value, so random URLs
      // cannot blow up the number of time series Prometheus has to keep.
      // req.routePrefix is recorded inside the router, because Express resets
      // req.baseUrl before an error reaches the app-level error handler.
      const route = req.route ? (req.routePrefix ?? req.baseUrl) + req.route.path : 'unmatched';
      const seconds = Number(process.hrtime.bigint() - started) / 1e9;
      requests.inc({ method: req.method, route, status_code: String(res.statusCode) });
      duration.observe({ method: req.method, route }, seconds);
    });
    next();
  }

  return {
    middleware,
    contentType: registry.contentType,
    render: () => registry.metrics(),
  };
}
