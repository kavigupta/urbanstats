#!/bin/bash
# Runs the production containers and checks that data outlives them.
set -ex
cd "$(dirname "$0")"

export SITE_ADDRESSES=localhost COMPOSE_PROJECT_NAME=urbanstats-persistent-test
trap 'docker compose logs; docker compose down --volumes' EXIT

docker compose up --build --detach --wait
curl="curl --fail --silent --show-error --insecure --retry 10 --retry-all-errors --retry-delay 1"
shortened=$($curl --header 'Content-Type: application/json' --data '{"full_text": "article.html?longname=USA"}' https://localhost/shorten | python3 -c 'import json, sys; print(json.load(sys.stdin)["shortened"])')

docker compose down
docker compose up --detach --wait
[ "$($curl --output /dev/null --write-out '%{redirect_url}' "https://localhost/s?c=$shortened")" = "https://urbanstats.org/article.html?longname=USA" ]
