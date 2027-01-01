#!/usr/bin/env bash
# Delete the Kind cluster and free all its CPU, memory and host ports.
set -euo pipefail
kind delete cluster --name anchorage
