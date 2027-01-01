#!/usr/bin/env bash
# Run the k6 load test against the Kind cluster and record how the HPA reacts.
# Needs Docker and kubectl. Usage: scripts/load-test.sh [base-url]
set -euo pipefail

cd "$(dirname "$0")/.."
BASE_URL=${1:-http://localhost:30080}
NS=anchorage
LOG=$(mktemp)

kubectl -n "$NS" get hpa backend >/dev/null

hpa() {
  kubectl -n "$NS" get hpa backend -o jsonpath='cpu {.status.currentMetrics[0].resource.current.averageUtilization}%/70%  replicas {.status.currentReplicas} (desired {.status.desiredReplicas})'
}
echo "HPA before: $(hpa)"

# sample the HPA every 10 s while the test runs
(
  start=$(date +%s)
  while true; do
    printf 't+%3ss  %s\n' "$(( $(date +%s) - start ))" "$(hpa)"
    sleep 10
  done
) > "$LOG" 2>/dev/null &
watcher=$!
trap 'kill $watcher 2>/dev/null || true; rm -f "$LOG"' EXIT

docker run --rm -i --network host -e BASE_URL="$BASE_URL" \
  grafana/k6:0.55.0 run --quiet - < scripts/load-test.js

kill $watcher 2>/dev/null || true
echo
echo "HPA during the test:"
cat "$LOG"
echo
kubectl -n "$NS" get pods -l app=backend
