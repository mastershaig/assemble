#!/usr/bin/env bash
# The Assemble container is not running on the server: (re)starts it and saves what happened (files, build output,
# container state, app log) to deploy/app-check.txt (git-ignored) for reading back.
# Usage: bash deploy/check-app.sh
set -uo pipefail
HOST=${HOST:-root@178.104.39.197}
KEY=${KEY:-$HOME/.ssh/followlens_deploy}
OUT="$(dirname "$0")/app-check.txt"
ssh -i "$KEY" -o ConnectTimeout=15 "$HOST" '
  cd /opt/assemble 2>/dev/null || { echo "/opt/assemble is missing: run deploy/deploy.sh first"; exit 0; }
  echo "== files"; ls -la | head -30; ls deploy; test -f .env && echo ".env present" || echo ".env MISSING"
  echo "== disk"; df -h / | tail -1; du -sh /opt/assemble /opt/assemble/* 2>/dev/null | sort -h | tail -8
  echo "== docker network edge"; docker network ls | grep edge
  echo "== up --build"; docker compose -p assemble -f deploy/docker-compose.yml up -d --build 2>&1 | tail -40
  echo "== containers"; docker ps -a --format "{{.Names}}  {{.Status}}" | grep -i assemble
  sleep 5
  echo "== app log"; docker compose -p assemble -f deploy/docker-compose.yml logs --tail 40 2>&1
' > "$OUT" 2>&1
echo "Saved to $OUT"
