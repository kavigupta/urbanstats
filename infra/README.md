# Cloudflare configuration

OpenTofu config for the `urbanstats.org` zone and the R2 bucket. Change these here rather than in the
dashboard, since the next apply reverts dashboard edits to them. The embed Worker and its routes are
in [`react/cf-og-worker/wrangler.toml`](../react/cf-og-worker/wrangler.toml) instead.

```
export CLOUDFLARE_API_TOKEN=...   # edit access to the zone and R2
export AWS_ACCESS_KEY_ID=...      # an R2 token for the state bucket only
export AWS_SECRET_ACCESS_KEY=...
export AWS_ENDPOINT_URL_S3=https://<account id>.r2.cloudflarestorage.com
tofu init
tofu plan
```

State is in the private `urbanstats-terraform-state` bucket. That bucket was made by hand, because the
state has to exist before OpenTofu can manage anything.
