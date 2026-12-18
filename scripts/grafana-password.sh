#!/usr/bin/env bash
# Print the generated Grafana admin password.
set -euo pipefail
kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d
echo
