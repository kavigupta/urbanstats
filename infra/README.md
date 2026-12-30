# Cloudflare configuration

OpenTofu config for the `urbanstats.org` zone and the R2 bucket the site is mirrored to. Change these here
rather than in the dashboard, since the next apply reverts dashboard edits to them. The embed Worker and its routes are
in [`react/cf-og-worker/wrangler.toml`](../react/cf-og-worker/wrangler.toml) instead.

Every site deploy applies this, from the commit the site was built from. See
[`site_workflows/apply-cloudflare-config.yml`](../site_workflows/apply-cloudflare-config.yml), which
stops if the plan would delete anything. Apply a deletion by hand before deploying it.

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
