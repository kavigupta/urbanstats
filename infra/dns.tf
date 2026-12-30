# Leaves out the records Cloudflare manages itself, for custom domains on buckets and Workers.
locals {
  dns_records = {
    github_pages_108 = {
      type     = "A"
      name     = "urbanstats.org"
      content  = "185.199.108.153"
      proxied  = true
      priority = null
    }
    github_pages_109 = {
      type     = "A"
      name     = "urbanstats.org"
      content  = "185.199.109.153"
      proxied  = true
      priority = null
    }
    github_pages_110 = {
      type     = "A"
      name     = "urbanstats.org"
      content  = "185.199.110.153"
      proxied  = true
      priority = null
    }
    github_pages_111 = {
      type     = "A"
      name     = "urbanstats.org"
      content  = "185.199.111.153"
      proxied  = true
      priority = null
    }
    google_verification = {
      type     = "CNAME"
      name     = "qtgkrl2whpsh.urbanstats.org"
      content  = "gv-ej3f7ic3m7mt7c.dv.googlehosted.com"
      proxied  = false
      priority = null
    }
    mailgun_dkim = {
      type     = "TXT"
      name     = "mx._domainkey.urbanstats.org"
      content  = "\"k=rsa; p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCp+u7HKKBkDGvtxyAhoCHW5P3eQkxPRr1yCsfirVW2m9fd22+dtizYaGHQxJur6jwpa6ZhhgcpQWE4+l5ixfGiMjzznX8qZq77xi3z4KlQ7oXVaUh/H0O5FY7ne8MZqmURUWnPN1Ae+OJpUo5HO4uTSyxm\" \"XgzSCaG5CdQ9PBrxwwIDAQAB\""
      proxied  = false
      priority = null
    }
    mailgun_mxa = {
      type     = "MX"
      name     = "urbanstats.org"
      content  = "mxa.mailgun.org"
      proxied  = false
      priority = 10
    }
    mailgun_mxb = {
      type     = "MX"
      name     = "urbanstats.org"
      content  = "mxb.mailgun.org"
      proxied  = false
      priority = 10
    }
    mailgun_spf = {
      type     = "TXT"
      name     = "urbanstats.org"
      content  = "\"v=spf1 include:mailgun.org ~all\""
      proxied  = false
      priority = null
    }
    persistent = {
      type     = "A"
      name     = "persistent.urbanstats.org"
      content  = "168.235.81.104"
      proxied  = false
      priority = null
    }
    s = {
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
