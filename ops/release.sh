#!/bin/bash
# Installed separately on the manager as an OpenSSH forced command.
set -euo pipefail
umask 077
service=progwise-prod_web
if [[ ${SSH_ORIGINAL_COMMAND:-} == check ]]; then
  exec docker service inspect "$service" --format '{{.Spec.Name}} {{.Spec.UpdateConfig.FailureAction}}'
fi
[[ ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy\ (sha256:[0-9a-f]{64})$ ]] || exit 64
image="ghcr.io/progwise/web@${BASH_REMATCH[1]}"
exec 9>"$HOME/.progwise-prod.lock"
flock -w 600 9
export DOCKER_CONFIG
DOCKER_CONFIG=$(mktemp -d)
trap 'rm -rf -- "$DOCKER_CONFIG"' EXIT
timeout 30 docker login ghcr.io -u github-actions --password-stdin >/dev/null
timeout 600 docker service update --quiet --detach=false --with-registry-auth \
  --no-resolve-image --image "$image" "$service"
# A rollback can also converge. Require the exact requested release.
actual=$(docker service inspect "$service" --format '{{.Spec.TaskTemplate.ContainerSpec.Image}} {{.UpdateStatus.State}}')
[[ "$actual" == "$image completed" ]] || { echo "Release did not complete" >&2; exit 1; }
