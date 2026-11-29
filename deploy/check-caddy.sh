#!/usr/bin/env bash
# Why does https://assemble.178-104-39-197.sslip.io fail? Saves the edge Caddy's recent log lines about it, plus the
# app container's state, to deploy/caddy-check.txt (git-ignored) for reading back.
# Usage: bash deploy/check-caddy.sh
set -uo pipefail
HOST=${HOST:-root@178.104.39.197}
KEY=${KEY:-$HOME/.ssh/followlens_deploy}
OUT="$(dirname "$0")/caddy-check.txt"
ssh -i "$KEY" -o ConnectTimeout=15 "$HOST" '
  echo "== containers"; docker ps --format "{{.Names}}  {{.Status}}" | grep -iE "caddy|assemble"
  echo "== caddy log (assemble, last 2 h)"; docker logs --since 2h $(docker ps -qf name=caddy) 2>&1 | grep -i assemble | tail -25
  echo "== caddy errors (last 30 min)"; docker logs --since 30m $(docker ps -qf name=caddy) 2>&1 | grep -iE "error|rateLimited|too many" | tail -15
' > "$OUT" 2>&1
echo "Saved to $OUT"
