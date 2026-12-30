resource "cloudflare_r2_bucket" "site" {
  account_id = local.account_id
  name       = "urbanstats-site"

  lifecycle {
    prevent_destroy = true
  }
}

import {
  to = cloudflare_r2_bucket.site
  id = "${local.account_id}/urbanstats-site/default"
}

resource "cloudflare_r2_custom_domain" "site" {
  account_id  = local.account_id
  zone_id     = local.zone_id
  bucket_name = cloudflare_r2_bucket.site.name
  domain      = "r2.urbanstats.org"
  enabled     = true
  min_tls     = "1.0"
}

import {
  to = cloudflare_r2_custom_domain.site
  id = "${local.account_id}/urbanstats-site/r2.urbanstats.org"
}

resource "cloudflare_ruleset" "cache" {
  zone_id = local.zone_id
  name    = "default"
  kind    = "zone"
  phase   = "http_request_cache_settings"

  rules = [
    {
      ref         = "bd57a889454942e0888a412907a2a151"
      description = "R2 site: cache everything"
      expression  = "(http.host eq \"r2.urbanstats.org\")"
      action      = "set_cache_settings"
      enabled     = true
      action_parameters = {
        cache = true
        # Longer than the max-age browsers see, since every deploy purges the cache.
        edge_ttl = {
          mode    = "override_origin"
          default = 86400
          status_code_ttl = [
            {
              status_code_range = { from = 400 }
              value             = -1 # no-store
            }
          ]
        }
        browser_ttl = {
          mode = "respect_origin"
        }
      }
    }
  ]
}

import {
  to = cloudflare_ruleset.cache
  id = "zones/${local.zone_id}/8502c217d8bb4285a09e7c4552334faf"
}
