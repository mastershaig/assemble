#!/usr/bin/env bash
# Copies the app (with .env and the warm cache) to the server and (re)starts it behind the edge Caddy.
# Usage: deploy/deploy.sh   (HOST and KEY can be overridden)
set -euo pipefail
HOST=${HOST:-root@178.104.39.197}
KEY=${KEY:-$HOME/.ssh/followlens_deploy}
cd "$(dirname "$0")/.."
# Only what the app needs: no training data (distil/, ~0.5 GB), local evaluation data or git history. --delete-excluded
# also removes them from the server if an earlier deploy copied them.
rsync -az --delete --delete-excluded -e "ssh -i $KEY" --exclude .git --exclude node_modules --exclude public/_eval --exclude distil --exclude .impeccable --exclude .DS_Store --exclude "deploy/*.txt" ./ "$HOST:/opt/assemble/"
ssh -i "$KEY" "$HOST" 'mkdir -p /opt/assemble/cache && chown -R 1000:1000 /opt/assemble/cache && cd /opt/assemble && docker compose -p assemble -f deploy/docker-compose.yml up -d --build'
echo "Live: https://assemble.178-104-39-197.sslip.io"
