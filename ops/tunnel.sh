#!/bin/bash
# Resolve the current staging task on its worker. Reconnect after replacement.
set -euo pipefail
opts=(-o BatchMode=yes -o StrictHostKeyChecking=yes -o ServerAliveInterval=30)
worker=${1:?supply a trusted worker SSH alias}
[[ $worker =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]]
ip=$(ssh "${opts[@]}" "$worker" 'sh -se' <<'REMOTE'
set -- $(docker ps --filter label=com.docker.swarm.service.name=progwise-stage_web --filter health=healthy -q)
[ "$#" -eq 1 ]
sandbox=$(docker inspect "$1" --format '{{.NetworkSettings.SandboxID}}' | cut -c1-12)
docker network inspect docker_gwbridge --format '{{range .Containers}}{{println .Name .IPv4Address}}{{end}}' |
  awk -v target="gateway_$sandbox" '$1==target{split($2,a,"/");print a[1]}'
REMOTE
)
[[ $ip =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]
exec ssh "${opts[@]}" -N -o ExitOnForwardFailure=yes -L "127.0.0.1:4388:$ip:8080" "$worker"
