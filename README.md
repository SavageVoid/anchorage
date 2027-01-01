# Anchorage

**A small, production-style Kubernetes platform that runs, scales and watches a three-tier web app, and fits on an 8 GB laptop.**

Containers, self-healing replicated deployments, persistent storage, autoscaling, Prometheus metrics, a Grafana dashboard and alert rules that don't fire on noise. All of it is declared in git and comes up with one command. The sample workload is a book catalogue (React + Node.js + PostgreSQL), but the platform only depends on a small [app contract](#plug-in-your-own-app), so any web app that follows it can run in its place.

![Grafana dashboard](docs/screenshots/grafana-01-dashboard.png)

---

## Highlights

| | What | Why it matters |
|---|---|---|
| 🧱 | **App-agnostic platform.** The workload is two images in [`kustomization.yaml`](platform/k8s/kustomization.yaml) plus a 3-point contract (`/health`, `/metrics`, port 3000). | Swap the sample app for any other without touching Deployments, Services, scrape config, dashboard or alerts. |
| 🔔 | **Alerting that doesn't cry wolf.** The 5xx alert uses a traffic guard, excludes probe and scrape traffic, guards against division by zero and waits 2 minutes before firing. | One failed request on an idle system is a "100% error rate" but not an incident. It was checked with a real failure test (below). |
| 🩹 | **Failures degrade instead of crash.** The API survives a database outage: it answers 5xx, keeps its pods Ready, and reconnects by itself. | Found during failure testing. The first version crash-looped when PostgreSQL went away, which hid the outage from the metrics instead of showing it. |
| 🔁 | **Zero-downtime rollouts.** `maxUnavailable: 0`, a `preStop` drain, graceful `SIGTERM` handling and PodDisruptionBudgets. | A rolling update or node drain never drops in-flight requests or takes the last pod away. |
| 📦 | **Monitoring as code.** Scrape config, data source, dashboard and alert rules are files in git, turned into ConfigMaps and provisioned into Grafana. | After any restart Grafana comes back exactly the same. No click-ops, reviewable diffs. |
| 🪶 | **Frugal by design.** Tuned requests/limits, filtered cAdvisor series, 12 h retention, kube-state-metrics limited to 8 object types, telemetry off, no ingress controller. | The whole stack (3-tier app, Prometheus, Grafana, kube-state-metrics) asks for **0.3 CPU and 576 MiB** of memory. |
| 🔒 | **Secure defaults.** Non-root containers, read-only root filesystems, all Linux capabilities dropped, no service-account tokens in app pods, credentials generated at deploy time, `/metrics` not exposed publicly. | Matches common Kubernetes hardening baselines (Pod Security "restricted"-style settings) without extra tooling. |
| 👀 | **You can see the load balancing.** Every API response says which pod served it, and the web UI charts requests per replica live. | Makes Services, replicas and failover visible in a browser, not just in `kubectl`. |

## Architecture

```mermaid
flowchart LR
  user([Browser]) -->|":30080"| fe

  subgraph ns_app["namespace: anchorage"]
    fe["frontend ×2<br/>nginx-unprivileged<br/>static React build"]
    be["backend ×2–4 (HPA)<br/>Node.js API"]
    db[("PostgreSQL<br/>PVC 1 Gi")]
    fe -->|"/api → Service backend:3000"| be
    be -->|"Service DNS<br/>postgres.anchorage.svc"| db
  end

  subgraph ns_mon["namespace: monitoring"]
    prom["Prometheus<br/>(k8s service discovery)"]
    ksm["kube-state-metrics"]
    graf["Grafana<br/>dashboard + alert rules"]
  end

  prom -->|"scrape /metrics<br/>every pod"| be
  prom -->|"cAdvisor CPU / memory"| kubelet["kubelet"]
  prom --> ksm
  graf -->|PromQL| prom
  ms["metrics-server"] --> hpa["HPA"] -.->|scale| be
```

* **Kind** runs a single-node Kubernetes cluster inside Docker. NodePorts are mapped straight to the host (`30080` app, `30090` Prometheus, `30300` Grafana), so no ingress controller or load balancer has to run. An [Ingress](platform/k8s/ingress.yaml) is included for clusters that have one.
* The **frontend** serves the static build and reverse-proxies `/api` to the `backend` Service, so the browser only ever talks to one origin (no CORS, no hard-coded hosts).
* **Prometheus** finds API pods through the endpoints of the `backend` Service. When the HPA adds a pod, it is scraped within seconds without any config change.

## Built for an 8 GB laptop

The platform was developed and tested on a Windows 11 laptop with 8 GB RAM (WSL2 + Docker Engine + Kind), next to a browser and an editor. Every component has explicit requests and limits, sized from real measurements:

| Component | Replicas | Request (each) | Limit (each) | Measured |
|---|---|---|---|---|
| backend (Node.js) | 2 (HPA 2–4) | 50m / 64 Mi | 300m / 192 Mi | 29–38 Mi, ~8m CPU |
| frontend (nginx) | 2 | 20m / 32 Mi | 200m / 64 Mi | 7 Mi, ~1m CPU |
| PostgreSQL | 1 | 50m / 128 Mi | 500m / 256 Mi | 26 Mi, ~7m CPU |
| Prometheus | 1 | 50m / 128 Mi | 500m / 384 Mi | |
| kube-state-metrics | 1 | 10m / 32 Mi | 200m / 96 Mi | |
| Grafana | 1 | 50m / 96 Mi | 500m / 256 Mi | |
| **Total** | | **300m / 576 Mi** | **2.7 cores / 1.5 GiB** | app at idle: **~24m CPU** for 5 pods |

*Measured with `kubectl top` on the first deployment ([screenshot](docs/screenshots/k8s-02-limits-probes-hpa-top.png)).*

What keeps it small:

* **Images:** the web image is a multi-stage build: Node.js only at build time, then static files on nginx. It is **20 MB compressed** (73.8 MB unpacked). The API image has production dependencies only, installed from the lockfile, with the npm cache removed ([screenshot](docs/screenshots/k8s-03-image-sizes-and-monitoring-stack.png)).
* **Prometheus:** cAdvisor exposes hundreds of series per container. A `metric_relabel_configs` rule keeps only the two the dashboard uses (CPU and working-set memory). Retention is 12 h, and storage is an `emptyDir`.
* **Metric cardinality:** the API labels metrics with the route pattern (`/api/books`), never the raw URL. Scanner and typo URLs all share one `unmatched` label, so random paths cannot grow the series count.
* **kube-state-metrics:** limited to 8 resource types instead of all of them.
* **Grafana:** usage reporting, update checks and the news feed are off. State is rebuilt from files, so it needs no volume.
* **No extra controllers:** NodePort mapping instead of an ingress controller, and the HPA uses the small metrics-server instead of a custom-metrics adapter.
* **Switch-off:** `scripts/down.sh` deletes the cluster and frees every port and byte of RAM. `scripts/up.sh` rebuilds it from git.

## Quick start

Needs Docker, [kind](https://kind.sigs.k8s.io/) and kubectl.

```bash
scripts/up.sh          # cluster + secrets + app + monitoring, idempotent
```

| | URL |
|---|---|
| App | http://localhost:30080 |
| Prometheus | http://localhost:30090 |
| Grafana | http://localhost:30300 (user `admin`, password from `scripts/grafana-password.sh`) |

```bash
kubectl -n anchorage get pods,svc,pvc,hpa
scripts/chaos-db-outage.sh start     # failure test, see below
scripts/down.sh                      # delete everything
```

Without Kubernetes: `cp .env.example .env && docker compose up -d --build`, then open http://localhost:8081.

## Plug in your own app

The platform needs three things from a workload:

1. **Images:** a web image serving on port `8080` that proxies `/api/` to `http://backend:3000`, and an API image listening on port `3000`. Set both in [`platform/k8s/kustomization.yaml`](platform/k8s/kustomization.yaml).
2. **`GET /health`:** returns 200 while the process can serve HTTP. It must *not* check the database (see [why](#reliability-decisions)).
3. **`GET /metrics`:** Prometheus format, with `http_requests_total{method,route,status_code}` and, for the latency panel, `http_request_duration_seconds` (histogram). `route` must be the route pattern, not the raw path.

Everything else (Services, probes, autoscaling, scraping, dashboard, alerts) works unchanged. The API reads `DATABASE_URL`, which is built from the ConfigMap and Secret.

## Reliability decisions

| Decision | Reason |
|---|---|
| Liveness `/health` does not touch the database | If it did, a database outage would make Kubernetes restart every healthy API pod. The outage would turn into CrashLoopBackOff, and the 5xx responses users actually see would never be recorded. |
| API starts without the database and connects with exponential backoff (1 s → 15 s) | No init container is needed, and the pods don't crash-loop because PostgreSQL started a few seconds later. |
| Pool `error` listener + 3 s connect timeout | A dropped idle connection no longer kills the process. Requests fail fast with 5xx, which the alert can see. |
| Schema migration in one transaction behind a Postgres advisory lock | Two replicas starting at once cannot create or seed tables twice. |
| `RollingUpdate` with `maxUnavailable: 0`, `maxSurge: 1` | There is always full capacity during a rollout. |
| `preStop: sleep 5` + `SIGTERM` handler (`server.close`, drain, close pool) | The pod leaves the Service endpoints before it stops accepting connections, so in-flight requests finish. |
| PodDisruptionBudget `minAvailable: 1` for web and API | A node drain can never take the last replica. |
| PostgreSQL `Recreate` strategy | Two database pods must never mount the same ReadWriteOnce volume. |
| HPA scale-down stabilisation 120 s | No flapping between 2 and 4 pods on bursty traffic. |
| Order totals summed in integer cents | `0.1 + 0.2` never ends up on an invoice. |

## Observability

**Prometheus** scrapes four jobs: `app-backend` (every API pod, via service discovery), `kubernetes-cadvisor` (container CPU and memory), `kube-state-metrics` (desired vs available replicas, readiness) and itself.

**Grafana dashboard: "Anchorage · Service overview"** ([JSON](platform/monitoring/grafana/dashboards/anchorage-overview.json)), 13 panels:

* pods available / desired, scrape targets up, live 5xx rate against the alert threshold, total requests
* request rate total and per route; request rate by status code (2xx green, 4xx orange, 5xx red)
* requests by status code since start
* CPU per API pod and per container; memory working set per container
* replica availability and readiness over time
* latency p50 / p95 / p99 from the request-duration histogram

Useful queries:

```promql
sum(rate(http_requests_total[5m]))                                   # requests per second
sum by (status_code) (rate(http_requests_total[5m]))                 # ... split by status
histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))   # p95 latency
sum(rate(container_cpu_usage_seconds_total{namespace="anchorage", container!="", container!="POD"}[5m]))
```

### Alert rules ([file](platform/monitoring/grafana/provisioning/alerting/alert-rules.yaml))

**API HTTP 5xx error rate above 5%** (critical), evaluated every 30 s:

```promql
# A: share of user requests answered with 5xx, in %
((sum(rate(http_requests_total{job="app-backend", status_code=~"5..", route!~"/health|/metrics|/api/status"}[5m])) or vector(0))
  / clamp_min(sum(rate(http_requests_total{job="app-backend", route!~"/health|/metrics|/api/status"}[5m])), 0.001)) * 100
# B: user traffic in req/s
sum(rate(http_requests_total{job="app-backend", route!~"/health|/metrics|/api/status"}[5m])) or vector(0)
# condition, must hold for 2 minutes
$A > 5 && $B > 0.05
```

| False-alarm guard | How |
|---|---|
| Machine traffic excluded | Probes (`/health`), scrapes (`/metrics`) and the UI's status poll (`/api/status`) neither hide errors nor count as users. |
| Minimum traffic | B > 0.05 req/s (about 15 requests in 5 min), so one failed request on an idle system is not an incident. |
| No division by zero | `clamp_min(…, 0.001)`, plus `or vector(0)` so "no 5xx yet" is 0%, not *no data*. |
| Sustained only | Pending for 2 minutes before Firing. *No data* counts as OK. |

**API running below desired replicas** (warning): desired − available > 0 for 3 minutes. Rollouts and scale-ups finish well inside that window.

## Failure test: database outage

[`scripts/chaos-db-outage.sh`](scripts/chaos-db-outage.sh) scales PostgreSQL to 0 while sending about 1 req/s of real traffic, then restores it.

Result from the first run:

```
t+0s     Normal    PostgreSQL scaled to 0, traffic running; API pods stay 1/1 Running
t+60s    Pending   error rate 100% > 5%, traffic 0.17 req/s > 0.05
t+180s   Firing    condition held for 2 minutes
stop  -> PostgreSQL back to 1, rows intact on the PVC, alert returns to Normal
```

| Pending | Firing | State history |
|---|---|---|
| ![pending](docs/screenshots/alert-01-pending.png) | ![firing](docs/screenshots/alert-02-firing.png) | ![history](docs/screenshots/alert-03-state-history.png) |

These properties were verified on the running cluster:

* **Self-healing:** a deleted pod is replaced by its Deployment.
* **Persistence:** a book added through the API survived the PostgreSQL pod being deleted and recreated.
* **Stays up:** the API pods stayed Ready for the whole outage.

## Repository layout

```
app/
  backend/            Node.js API: src/ (app, db, metrics, server), tests, Dockerfile
  frontend/           React UI (Vite), nginx.conf, multi-stage Dockerfile
platform/
  kind/cluster.yaml   single-node cluster with host port mappings
  k8s/                kustomization, namespace, config, PostgreSQL+PVC, backend, frontend, HPA, ingress
  monitoring/         Prometheus, kube-state-metrics, Grafana manifests
    prometheus/       prometheus.yml (scrape config)
    grafana/          provisioning (data source, dashboards, alert rules) and dashboard JSON
scripts/              up, down, build-push, deploy-monitoring, chaos-db-outage, grafana-password
docs/screenshots/
docker-compose.yml    run the workload without Kubernetes
```

## Development

```bash
cd app/backend  && npm ci && npm test     # API tests, no database needed
cd app/frontend && npm ci && npm run dev  # UI on :5173, proxies /api to localhost:3000
scripts/build-push.sh 1.0.1               # build, tag and push both images
KIND=1 PUSH=0 scripts/build-push.sh dev   # ...or load them straight into Kind
```

Images: [`ayaanvashu/anchorage-backend`](https://hub.docker.com/r/ayaanvashu/anchorage-backend) and [`ayaanvashu/anchorage-frontend`](https://hub.docker.com/r/ayaanvashu/anchorage-frontend) on Docker Hub.

## Screenshots

| | |
|---|---|
| ![ui](docs/screenshots/web-01-ui-preview.png) | ![targets](docs/screenshots/prom-01-targets-up.png) |
| Web UI with the live replica view | Prometheus: every API pod discovered and UP |
| ![pods](docs/screenshots/k8s-01-pods-services-pvc.png) | ![status](docs/screenshots/prom-02-requests-by-status-code.png) |
| Pods, Services and the bound PVC | Requests by status code: the 500s start when the database goes down and stop when it is back |

> The cluster, Prometheus and Grafana screenshots are from the platform's first deployment. The namespace and labels were still named after the first sample workload then, and were generalised afterwards. The UI preview shows the current web app against a local API.

## Roadmap

* GitHub Actions: run tests, build images, scan them with Trivy and push on tag
* Alert delivery to email or Slack through a Grafana contact point
* NetworkPolicies (default deny, allow web → API → database) on a CNI that enforces them
* Helm chart or Argo CD application for GitOps deployment
* k6 load test that shows the HPA scaling from 2 to 4 API pods

## License

[MIT](LICENSE) © 2026 Ayaan Vashu
