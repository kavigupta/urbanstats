#!/bin/bash
# Runs on the server, from /usr/local/bin/deploy in infra/persistent/cloud-init.yml.
set -ex
cd "$(dirname "$0")"

docker compose up --build --detach --wait --remove-orphans
docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile
docker image prune --force
