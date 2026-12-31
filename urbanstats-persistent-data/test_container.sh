#!/bin/bash
# Runs the production containers and checks that data outlives them, and that a lost database can be restored.
set -ex
cd "$(dirname "$0")"

export SITE_ADDRESSES=localhost COMPOSE_PROJECT_NAME=urbanstats-persistent-test COMPOSE_FILE=compose.yml:compose.test.yml
export LITESTREAM_ENDPOINT=http://localhost:8333 LITESTREAM_ACCESS_KEY_ID=key LITESTREAM_SECRET_ACCESS_KEY=secret LITESTREAM_HEARTBEAT_URL=http://localhost:8333
export LITESTREAM_ENCRYPTION_KEY=$(openssl rand -base64 32)
trap 'docker compose logs; docker compose down --volumes' EXIT

docker compose up --build --detach --wait
curl="curl --fail --silent --show-error --insecure --retry 10 --retry-all-errors --retry-delay 1"
shortened=$($curl --header 'Content-Type: application/json' --data '{"full_text": "article.html?longname=USA"}' https://localhost:8443/shorten | python3 -c 'import json, sys; print(json.load(sys.stdin)["shortened"])')
check_link() {
  [ "$($curl --output /dev/null --write-out '%{redirect_url}' "https://localhost:8443/s?c=$shortened")" = "https://urbanstats.org/article.html?longname=USA" ]
}

docker compose down
docker compose up --detach --wait
check_link

# Longer than the monitor-interval in litestream.yml
sleep 15
docker compose kill app litestream
docker compose run --rm --no-deps app sh -c 'rm -r /data/db.sqlite3* /data/.db.sqlite3-litestream'
docker compose run --rm --no-deps litestream restore /data/db.sqlite3
if docker compose run --rm --no-deps --env LITESTREAM_ENCRYPTION_KEY= litestream restore -o /tmp/unencrypted.sqlite3 /data/db.sqlite3; then exit 1; fi
docker compose up --detach --wait
check_link
