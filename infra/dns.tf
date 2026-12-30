# Leaves out the records Cloudflare manages itself, for custom domains on buckets and Workers.
locals {
  dns_records = {
    github_pages_108 = {
      id       = "7bbf32c19cd446d8428df6404d46323f"
      type     = "A"
      name     = "urbanstats.org"
      content  = "185.199.108.153"
      proxied  = true
      priority = null
    }
    github_pages_109 = {
      id       = "20f3b96ed2cf49d1413704bf9adb253c"
      type     = "A"
      name     = "urbanstats.org"
      content  = "185.199.109.153"
      proxied  = true
      priority = null
    }
    github_pages_110 = {
      id       = "327599a1607573adea6d406632e45118"
      type     = "A"
      name     = "urbanstats.org"
      content  = "185.199.110.153"
      proxied  = true
      priority = null
    }
    github_pages_111 = {
      id       = "b906fe6d752f74396685e74ea103af91"
      type     = "A"
      name     = "urbanstats.org"
      content  = "185.199.111.153"
      proxied  = true
      priority = null
    }
    google_verification = {
      id       = "23ab72d3fdc2ce720c8ce9fe2c14c418"
      type     = "CNAME"
      name     = "qtgkrl2whpsh.urbanstats.org"
      content  = "gv-ej3f7ic3m7mt7c.dv.googlehosted.com"
      proxied  = false
      priority = null
    }
    mailgun_dkim = {
      id       = "23db8712572bed0ceb1b0ad37a55deba"
      type     = "TXT"
      name     = "mx._domainkey.urbanstats.org"
      content  = "\"k=rsa; p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCp+u7HKKBkDGvtxyAhoCHW5P3eQkxPRr1yCsfirVW2m9fd22+dtizYaGHQxJur6jwpa6ZhhgcpQWE4+l5ixfGiMjzznX8qZq77xi3z4KlQ7oXVaUh/H0O5FY7ne8MZqmURUWnPN1Ae+OJpUo5HO4uTSyxm\" \"XgzSCaG5CdQ9PBrxwwIDAQAB\""
      proxied  = false
      priority = null
    }
    mailgun_mxa = {
      id       = "aaf76bfd0b98a542c19f895a61d6cf79"
      type     = "MX"
      name     = "urbanstats.org"
      content  = "mxa.mailgun.org"
      proxied  = false
      priority = 10
    }
    mailgun_mxb = {
      id       = "6495fd59d077258be3150bb07d74ffb5"
      type     = "MX"
      name     = "urbanstats.org"
      content  = "mxb.mailgun.org"
      proxied  = false
      priority = 10
    }
    mailgun_spf = {
      id       = "bb61672dc2916e33ed67b1255646c01d"
      type     = "TXT"
      name     = "urbanstats.org"
      content  = "\"v=spf1 include:mailgun.org ~all\""
      proxied  = false
      priority = null
    }
    persistent = {
      id       = "a8a9c943bf70772295c69e6abeeeb273"
      type     = "A"
      name     = "persistent.urbanstats.org"
      content  = "168.235.81.104"
      proxied  = false
      priority = null
    }
    s = {
      id       = "91ccc7364a81daca21291e954b381bd6"
      type     = "A"
      name     = "s.urbanstats.org"
      content  = "168.235.81.104"
      proxied  = false
      priority = null
    }
  }
}

resource "cloudflare_dns_record" "records" {
  for_each = local.dns_records

  zone_id  = local.zone_id
  type     = each.value.type
  name     = each.value.name
  content  = each.value.content
  proxied  = each.value.proxied
  priority = each.value.priority
  ttl      = 1 # automatic

  lifecycle {
    prevent_destroy = true
  }
}

import {
  for_each = local.dns_records
  to       = cloudflare_dns_record.records[each.key]
  id       = "${local.zone_id}/${each.value.id}"
}
