#!/usr/bin/env bash
# One command from nothing to a running, monitored platform:
#   Kind cluster -> database secret -> workload -> monitoring stack.
# Safe to run again: every step is skipped or re-applied idempotently.
#
# Needs: docker, kind, kubectl.   Usage: scripts/up.sh
set -euo pipefail
cd "$(dirname "$0")/.."

CLUSTER=anchorage
NS=anchorage

random_secret() { head -c 18 /dev/urandom | od -An -tx1 | tr -d ' \n'; }

if ! kind get clusters 2>/dev/null | grep -qx "$CLUSTER"; then
  kind create cluster --config platform/kind/cluster.yaml
fi
kubectl config use-context "kind-$CLUSTER" >/dev/null

kubectl apply -f platform/k8s/namespace.yaml
# The database password is generated here and lives only in the cluster.
if ! kubectl -n "$NS" get secret db-credentials >/dev/null 2>&1; then
  kubectl -n "$NS" create secret generic db-credentials \
    --from-literal=POSTGRES_USER=anchorage \
    --from-literal=POSTGRES_PASSWORD="$(random_secret)"
fi

kubectl apply -k platform/k8s
kubectl -n "$NS" rollout status deploy/postgres --timeout=300s
kubectl -n "$NS" rollout status deploy/backend  --timeout=300s
kubectl -n "$NS" rollout status deploy/frontend --timeout=300s

bash scripts/deploy-monitoring.sh

echo
echo "App         http://localhost:30080"
echo "Prometheus  http://localhost:30090"
echo "Grafana     http://localhost:30300  (user admin, password: scripts/grafana-password.sh)"
