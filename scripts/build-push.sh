#!/usr/bin/env bash
# Build both images, tag them with a version and "latest", and push to Docker Hub.
#
#   scripts/build-push.sh 1.0.0            # build and push
#   PUSH=0 scripts/build-push.sh 1.0.0     # build only
#   KIND=1 PUSH=0 scripts/build-push.sh dev   # build and load into the Kind cluster
#
# Then set the same tag in platform/k8s/kustomization.yaml and `kubectl apply -k platform/k8s`.
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=${1:?usage: scripts/build-push.sh <version>}
REGISTRY=${REGISTRY:-docker.io/ayaanvashu}
PUSH=${PUSH:-1}

for part in backend frontend; do
  image="$REGISTRY/anchorage-$part"
  docker build --build-arg APP_VERSION="$VERSION" -t "$image:$VERSION" -t "$image:latest" "app/$part"
  if [ "$PUSH" = 1 ]; then docker push --all-tags "$image"; fi
  if [ "${KIND:-0}" = 1 ]; then kind load docker-image "$image:$VERSION" --name anchorage; fi
done
docker images --filter "reference=$REGISTRY/anchorage-*"
