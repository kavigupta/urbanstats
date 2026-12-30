terraform {
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "5.30.0"
    }
  }

  backend "s3" {
    bucket = "urbanstats-terraform-state"
    key    = "cloudflare.tfstate"
    region = "auto"

    use_path_style              = true
    use_lockfile                = true
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
  }
}

# Reads CLOUDFLARE_API_TOKEN.
provider "cloudflare" {}

data "cloudflare_zone" "site" {
  filter = {
    name = "urbanstats.org"
  }
}

locals {
  zone_id    = data.cloudflare_zone.site.zone_id
  account_id = data.cloudflare_zone.site.account.id
}
