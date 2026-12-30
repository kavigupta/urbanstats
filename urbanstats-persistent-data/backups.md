# Backups

[Litestream](https://litestream.io) copies `db.sqlite3` to the private `urbanstats-persistent-backups` R2
bucket every 10 seconds. Any moment in the last 30 days can be restored. The bucket and its retention
rules are in [`infra/persistent_backups.tf`](../infra/persistent_backups.tf).

The database is in WAL mode while Litestream runs, so copying `db.sqlite3` alone can miss recent writes.

## Installing on the server

1. Create an R2 token with Object Read & Write on `urbanstats-persistent-backups` only.
2. Put `CLOUDFLARE_ACCOUNT_ID`, `LITESTREAM_ACCESS_KEY_ID` and `LITESTREAM_SECRET_ACCESS_KEY` in
   `/etc/litestream.env`, readable only by root.
3. Install the [Litestream 0.5.21](https://github.com/benbjohnson/litestream/releases/tag/v0.5.21) binary to
   `/usr/local/bin/litestream`.
4. Copy `litestream.yml` to `/root/urbanstats-persistent-data` and `litestream.service` to `/etc/systemd/system`.
5. Run `systemctl daemon-reload && systemctl enable --now litestream`.

## Restoring

With the same three variables exported:

```
litestream restore -config litestream.yml -integrity-check full \
    -timestamp 2027-01-15T12:00:00Z -o restored.sqlite3 \
    /root/urbanstats-persistent-data/db.sqlite3
```

Leave out `-timestamp` for the latest copy. To put a restored database into production, stop the app and
Litestream, then replace `db.sqlite3` and remove `db.sqlite3-wal`, `db.sqlite3-shm` and
`.db.sqlite3-litestream`.

Only one server may back up to the bucket at a time.
