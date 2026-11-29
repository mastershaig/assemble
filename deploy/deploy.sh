#!/usr/bin/env bash
# Copies the app (with .env and the warm cache) to the server and (re)starts it behind the edge Caddy.
# Usage: deploy/deploy.sh   (HOST and KEY can be overridden)
set -euo pipefail
HOST=${HOST:-root@178.104.39.197}
KEY=${KEY:-$HOME/.ssh/followlens_deploy}
cd "$(dirname "$0")/.."
# Only what the app needs: no training data (distil/, ~0.5 GB), local evaluation data or git history. --delete-excluded
# also removes them from the server if an earlier deploy copied them.
# The cache is left out of the --delete copy: what the live site drew and read since the last deploy stays. Local
# answers are merged in afterwards (nothing on the server is deleted).
rsync -az --delete --delete-excluded -e "ssh -i $KEY" --exclude .git --exclude node_modules --exclude public/_eval --exclude distil --exclude .impeccable --exclude .DS_Store --exclude "deploy/*.txt" --exclude /cache ./ "$HOST:/opt/assemble/"
rsync -az -e "ssh -i $KEY" cache/ "$HOST:/opt/assemble/cache/"
ssh -i "$KEY" "$HOST" 'mkdir -p /opt/assemble/cache && chown -R 1000:1000 /opt/assemble/cache && cd /opt/assemble && docker compose -p assemble -f deploy/docker-compose.yml up -d --build && sleep 5 && docker compose -p assemble -f deploy/docker-compose.yml ps'
# The site must answer before the deploy counts as done.
for i in 1 2 3 4 5 6; do
  code=$(ssh -i "$KEY" "$HOST" "docker exec assemble-web-1 wget -qO- -S http://localhost:8080/ 2>&1 | head -1" || true)
  case "$code" in *200*) echo "Live: https://assemble.178-104-39-197.sslip.io (app answers)"; exit 0;; esac
  sleep 5
done
echo "WARNING: the app is not answering yet: run bash deploy/check-app.sh and look at deploy/app-check.txt"; exit 1
