#!/usr/bin/env bash
# Prometheus, kube-state-metrics, Grafana and metrics-server into the current
# kubectl context. Every ConfigMap is generated from files in git, so git is
# the single source of truth for scrape config, dashboard and alert rules.
set -euo pipefail
cd "$(dirname "$0")/.."
M=platform/monitoring

kubectl apply -f "$M/namespace.yaml"

cm() { kubectl -n monitoring create configmap "$@" --dry-run=client -o yaml | kubectl apply -f -; }
cm prometheus-config          --from-file=prometheus.yml="$M/prometheus/prometheus.yml"
cm grafana-datasources        --from-file="$M/grafana/provisioning/datasources/"
cm grafana-dashboard-provider --from-file="$M/grafana/provisioning/dashboards/"
cm grafana-alerting           --from-file="$M/grafana/provisioning/alerting/"
cm grafana-dashboards         --from-file="$M/grafana/dashboards/"

# Grafana admin password: random, created once, never committed.
if ! kubectl -n monitoring get secret grafana-admin >/dev/null 2>&1; then
  kubectl -n monitoring create secret generic grafana-admin \
    --from-literal=admin-user=admin \
    --from-literal=admin-password="$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"
fi

kubectl apply -f "$M/prometheus.yaml" -f "$M/kube-state-metrics.yaml" -f "$M/grafana.yaml"

# metrics-server powers `kubectl top` and the HPA. Kind's kubelet uses a
# self-signed certificate, hence --kubelet-insecure-tls (dev clusters only).
if ! kubectl -n kube-system get deploy metrics-server >/dev/null 2>&1; then
  kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/download/v0.7.2/components.yaml
  kubectl -n kube-system patch deploy metrics-server --type=json \
    -p='[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]'
fi

# pick up ConfigMap changes
kubectl -n monitoring rollout restart deploy/prometheus deploy/grafana
for d in prometheus kube-state-metrics grafana; do
  kubectl -n monitoring rollout status "deploy/$d" --timeout=300s
done
kubectl -n monitoring get pods,svc
