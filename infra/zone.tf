# Only the settings that were changed from Cloudflare's defaults.
locals {
  zone_settings = {
    always_use_https = "on"
    # 0 respects the origin's Cache-Control.
    browser_cache_ttl = 0
    # Not strict, which would reject GitHub's certificate once it expires on 2027-01-26.
    ssl = "full"
    # Stops Cloudflare from moving ssl to strict by itself.
    ssl_automatic_mode = "custom"
  }
}

resource "cloudflare_zone_setting" "settings" {
  for_each = local.zone_settings

  zone_id    = local.zone_id
  setting_id = each.key
  value      = each.value
}

import {
  for_each = local.zone_settings
  to       = cloudflare_zone_setting.settings[each.key]
  id       = "${local.zone_id}/${each.key}"
}

# Data centers fetch misses from one near the origin instead of each going to the origin. The first turns
# that on and the second picks the smart topology.
resource "cloudflare_argo_tiered_caching" "site" {
  zone_id = local.zone_id
  value   = "on"
}

resource "cloudflare_tiered_cache" "site" {
  zone_id = local.zone_id
  value   = "on"

  depends_on = [cloudflare_argo_tiered_caching.site]
}
