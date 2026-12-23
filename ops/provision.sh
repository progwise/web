#!/bin/bash
# Manager only. Secret values are read from files, never passed in arguments.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
case "${1:-}" in
  secrets)
    : "${SECRET_DIR:?absolute directory of owner-only secret files}"
    [[ $SECRET_DIR == /* ]]
    existing=$(docker secret ls --format '{{.Name}}')
    fields=(CLIENT_ID CLIENT_SECRET REFRESH_TOKEN MAILJET_API_KEY MAILJET_SECRET_KEY TURNSTILE_SECRET_KEY)
    if [[ ${ADVISOR_ENABLED:-0} == 1 ]]; then fields+=(OPENAI_API_KEY); fi
    for field in "${fields[@]}"; do
      ref="SECRET_$field"
      name=${!ref:?missing secret reference}
      [[ $name =~ ^[[:alnum:]][[:alnum:]_.-]*$ ]]
      if grep -Fxq "$name" <<< "$existing"; then continue; fi
      case "$field" in
        CLIENT_*|REFRESH_TOKEN) file="GOOGLE_$field" ;;
        *) file=$field ;;
      esac
      path="$SECRET_DIR/$file"
      [[ -f $path && -s $path && ! -L $path && -O $path && $(stat -c %a "$path") =~ ^[46]00$ ]] ||
        { echo "Check private input $file" >&2; exit 1; }
      docker secret create "$name" - < "$path" >/dev/null
    done ;;
  private|live)
    [[ ${IMAGE:-} =~ ^ghcr\.io/progwise/web@sha256:[0-9a-f]{64}$ ]] ||
      { echo "Use a verified production image digest" >&2; exit 1; }
    export PROXY_PEER=tasks.gateway
    if [[ $1 == private ]]; then
      services=$(docker service ls --format '{{.Name}}')
      if grep -Fxq progwise-prod_web <<< "$services"; then
        echo "Private bootstrap is only for a new stack" >&2; exit 1
      fi
      export PROXY_PEER=127.0.0.1
    fi
    stack=(-c production.yml)
    if [[ ${ADVISOR_ENABLED:-0} == 1 ]]; then stack+=(-c appointment-ai.yml); fi
    docker stack config "${stack[@]}" >/dev/null
    docker stack deploy --with-registry-auth "${stack[@]}" progwise-prod ;;
  monitor)
    cd monitor
    docker stack config -c stack.yml >/dev/null
    docker stack deploy -c stack.yml progwise-monitor ;;
  *) echo "Usage: $0 secrets|private|live|monitor" >&2; exit 64 ;;
esac
