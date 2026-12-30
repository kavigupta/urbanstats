#!/bin/bash
set -e
cd "$(dirname "$0")"
d=$(date '+%Y-%m-%d-%H-%M-%S')
folder=/home/kavi/persistent-urbanstats-backup/$d
mkdir $folder
litestream restore -config litestream.yml -o $folder/db.sqlite3 /root/urbanstats-persistent-data/db.sqlite3
