#!/usr/bin/env bash
# Controlled failure test for the "API HTTP 5xx error rate above 5%" alert.
#
#   start   scale PostgreSQL to 0 and send ~1 req/s to /api/books in the background.
#           The API pods stay Running and Ready (liveness does not depend on the
#           database) but every catalogue request now fails with HTTP 500.
#           Expected: Normal -> Pending within ~1 minute -> Firing 2 minutes later.
#   status  print the state of the alert rules (and the last HTTP codes seen)
#   stop    stop the traffic and bring PostgreSQL back; data is intact on the PVC
#
# Usage: scripts/chaos-db-outage.sh start|status|stop
set -uo pipefail
APP=${APP_URL:-http://localhost:30080}
GRAFANA=${GRAFANA_URL:-http://localhost:30300}
NS=anchorage
STATE=${TMPDIR:-/tmp}/anchorage-chaos
mkdir -p "$STATE"

grafana_password() { kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d; }

status() {
  curl -s -u "admin:$(grafana_password)" "$GRAFANA/api/prometheus/grafana/api/v1/rules" |
    jq -r '.data.groups[].rules[] | "\(.state | ascii_upcase)\t\(.name)"'
  if [ -f "$STATE/traffic.pid" ] && [ -f "$STATE/traffic.log" ]; then
    echo "last HTTP codes: $(tail -n 5 "$STATE/traffic.log" | tr '\n' ' ')"
  fi
}

case "${1:-}" in
  start)
    kubectl -n "$NS" scale deploy/postgres --replicas=0
    kubectl -n "$NS" wait --for=delete pod -l app=postgres --timeout=60s || true
    ( while true; do
        curl -s -o /dev/null -w '%{http_code}\n' "$APP/api/books"
        sleep 1
      done >"$STATE/traffic.log" 2>&1 ) &
    echo $! >"$STATE/traffic.pid"
    echo "PostgreSQL is down, traffic generator running (pid $(cat "$STATE/traffic.pid"))."
    echo "Watch Grafana > Alerting > Alert rules, or run: $0 status"
    ;;
  status)
    status
    kubectl -n "$NS" get pods -l app=backend
    ;;
  stop)
    [ -f "$STATE/traffic.pid" ] && kill "$(cat "$STATE/traffic.pid")" 2>/dev/null
    rm -f "$STATE/traffic.pid"
    kubectl -n "$NS" scale deploy/postgres --replicas=1
    kubectl -n "$NS" rollout status deploy/postgres --timeout=120s
    echo "Recovered. The alert returns to Normal once the 5-minute error rate drops below 5%."
    ;;
  *)
    echo "usage: $0 start|status|stop" >&2
    exit 1
    ;;
esac
