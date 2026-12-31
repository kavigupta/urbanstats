# Cloudflare configuration

OpenTofu config for the `urbanstats.org` zone and the R2 bucket the site is served from. Change these here
rather than in the dashboard, since the next apply reverts dashboard edits to them. The embed Worker and its routes are
in [`react/cf-og-worker/wrangler.toml`](../react/cf-og-worker/wrangler.toml) instead.

Every site deploy applies this, from the commit the site was built from. See the
`config` job in [`site_workflows/deploy-cloudflare.yml`](../site_workflows/deploy-cloudflare.yml), which
stops if the plan would delete anything. Apply a deletion by hand before deploying it.

Apply changes to R2 buckets by hand before deploying them too. The token in the site repository only has R2 Read,
since R2 Edit would let it unlock and delete the database backups.

```
export CLOUDFLARE_API_TOKEN=...   # Zone Read; DNS, Zone Settings, Cache Settings and Zone Transform Rules Edit; R2 Edit
export AWS_ACCESS_KEY_ID=...      # an R2 token for the state bucket only
export AWS_SECRET_ACCESS_KEY=...
export AWS_ENDPOINT_URL_S3=https://<account id>.r2.cloudflarestorage.com
tofu init
tofu plan
```

State is in the private `urbanstats-terraform-state` bucket. That bucket was made by hand, because the
state has to exist before OpenTofu can manage anything.

## The persistent data server

[`persistent/`](persistent) is a separate config for the RamNode VPS that runs
[`urbanstats-persistent-data`](../urbanstats-persistent-data). Site deploys don't apply it, because the VPS
holds the only live copy of the database. Apply it by hand from that directory.

It needs the three `AWS_` variables above, and RamNode's: download the OpenStack RC file from the RamNode
control panel and `source` it. Log in to the server as `root@<ip>`.

The site repository's
[`deploy-persistent.yml`](../site_workflows/deploy-persistent.yml) updates the app on the server to the
commit the site was built from. That fails if the commit isn't on `main`, because its SSH key is only allowed
to deploy merged code. To deploy any other commit, run `ssh root@persistent.urbanstats.org deploy <commit>`.
A new server needs its host key put in that workflow.

### Backups

Litestream copies the database to the R2 bucket in [`persistent_backups.tf`](persistent_backups.tf) every 10
seconds. It can be restored to within 30 seconds of any moment in the last 30 days. Litestream reads these from
`/root/urbanstats/urbanstats-persistent-data/.env` on the server, and deploys fail without them:

```
LITESTREAM_ENDPOINT=https://<account id>.r2.cloudflarestorage.com
LITESTREAM_ACCESS_KEY_ID=...       # an R2 token with Object Read & Write for the backup bucket only
LITESTREAM_SECRET_ACCESS_KEY=...
LITESTREAM_ENCRYPTION_KEY=...      # from `openssl rand -base64 32`. The backups can't be read without it, so keep a copy elsewhere
LITESTREAM_HEARTBEAT_URL=...       # the ping URL of the Healthchecks.io check that posts in Discord
```

`backup.sh` and `quiz_analysis.py` need the `litestream` command and the first four variables, with a read-only token.

After deploying a change to the replica's `path` in `litestream.yml`, run this in that directory on the server. Until
then backups fail, because Litestream's local records describe the files at the old path. The database isn't touched.

```
docker compose stop litestream
docker compose run --rm --no-deps litestream reset /data/db.sqlite3
docker compose up --detach
```

To restore, run this in that directory on the server. Leave out `-timestamp` for the latest backup.

```
docker compose stop app litestream
docker compose run --rm --no-deps app sh -c 'mkdir /data/old && mv /data/db.sqlite3* /data/.db.sqlite3-litestream /data/old'
docker compose run --rm --no-deps litestream restore -timestamp 2027-01-31T12:00:00Z /data/db.sqlite3
docker compose up --detach
```
