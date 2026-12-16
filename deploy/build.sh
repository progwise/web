#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tag="${1:?provide image tag}"
[[ "$tag" =~ ^[a-z0-9-]+$ ]]
# Only public site assets and runtime sources go to the builder.
COPYFILE_DISABLE=1 tar --format=ustar -czf - Dockerfile .dockerignore package.json package-lock.json astro.config.mjs tsconfig.json src public server |
  ssh -o BatchMode=yes -o StrictHostKeyChecking=yes gai-node-worker-001 "docker build -t progwise-web:$tag -"
