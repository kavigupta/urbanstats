terraform {
  required_providers {
    openstack = {
      source  = "terraform-provider-openstack/openstack"
      version = "3.6.0"
    }
  }

  backend "s3" {
    bucket = "urbanstats-terraform-state"
    key    = "persistent.tfstate"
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

# Reads the OS_* variables from RamNode's RC file.
provider "openstack" {
  region = "EWR"
}
