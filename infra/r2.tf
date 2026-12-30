locals {
  account_id = data.cloudflare_zone.site.account.id
}

resource "cloudflare_r2_bucket" "site" {
  account_id = local.account_id
  name       = "urbanstats-site"

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_r2_custom_domain" "site" {
  account_id  = local.account_id
  zone_id     = local.zone_id
  bucket_name = cloudflare_r2_bucket.site.name
  domain      = "r2.urbanstats.org"
  enabled     = true
  min_tls     = "1.0"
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

# GitHub Pages does both of these itself, and R2 does neither.
resource "cloudflare_ruleset" "rewrites" {
  zone_id = local.zone_id
  name    = "default"
  kind    = "zone"
  phase   = "http_request_transform"

  rules = [
    {
      ref         = "r2_index"
      description = "R2 site: index"
      expression  = "http.host eq \"r2.urbanstats.org\" and http.request.uri.path eq \"/\""
      action      = "rewrite"
      action_parameters = {
        uri = { path = { value = "/index.html" } }
      }
    },
    {
      ref         = "r2_extensionless"
      description = "R2 site: extensionless pages"
      # Only top-level paths, since data files like /quiz/1156 have no extension either.
      expression = "http.host eq \"r2.urbanstats.org\" and http.request.uri.path ne \"/\" and not http.request.uri.path contains \".\" and not http.request.uri.path wildcard \"/*/*\""
      action     = "rewrite"
      action_parameters = {
        uri = { path = { expression = "concat(http.request.uri.path, \".html\")" } }
      }
    },
  ]
}

# A bucket CORS policy only answers requests with an Origin, so the cache could hold a copy without the header.
resource "cloudflare_ruleset" "response_headers" {
  zone_id = local.zone_id
  name    = "default"
  kind    = "zone"
  phase   = "http_response_headers_transform"

  rules = [
    {
      ref         = "r2_allow_any_origin"
      description = "R2 site: allow any origin"
      expression  = "http.host eq \"r2.urbanstats.org\""
      action      = "rewrite"
      action_parameters = {
        headers = {
          "Access-Control-Allow-Origin" = { operation = "set", value = "*" }
        }
      }
    }
  ]
}

import {
  to = cloudflare_r2_bucket.site
  id = "${local.account_id}/urbanstats-site/default"
}

import {
  to = cloudflare_r2_custom_domain.site
  id = "${local.account_id}/urbanstats-site/r2.urbanstats.org"
}

import {
  to = cloudflare_ruleset.cache
  id = "zones/${local.zone_id}/8502c217d8bb4285a09e7c4552334faf"
}

import {
  to = cloudflare_ruleset.rewrites
  id = "zones/${local.zone_id}/b3b859923dfd49849832ed6871c1117d"
}

import {
  to = cloudflare_ruleset.response_headers
  id = "zones/${local.zone_id}/f420e5cbca5f42efa38fe74c4c3e0fd4"
}
