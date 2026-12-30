# Litestream writes here. See urbanstats-persistent-data/litestream.yml.
resource "cloudflare_r2_bucket" "persistent_backups" {
  account_id = local.account_id
  name       = "urbanstats-persistent-backups"

  lifecycle {
    prevent_destroy = true
  }
}

# Keeps a compromised server from deleting its own backups.
resource "cloudflare_r2_bucket_lock" "persistent_backups" {
  account_id  = local.account_id
  bucket_name = cloudflare_r2_bucket.persistent_backups.name

  rules = [
    {
      id      = "keep-30-days"
      enabled = true
      prefix  = ""
      condition = {
        type            = "Age"
        max_age_seconds = 30 * 24 * 60 * 60
      }
    }
  ]
}

resource "cloudflare_r2_bucket_lifecycle" "persistent_backups" {
  account_id  = local.account_id
  bucket_name = cloudflare_r2_bucket.persistent_backups.name

  rules = [
    {
      id         = "expire"
      enabled    = true
      conditions = { prefix = "" }
      # Restoring to 30 days ago needs the daily snapshot from before then.
      delete_objects_transition = {
        condition = {
          type    = "Age"
          max_age = 32 * 24 * 60 * 60
        }
      }
      abort_multipart_uploads_transition = {
        condition = {
          type    = "Age"
          max_age = 7 * 24 * 60 * 60
        }
      }
    }
  ]
}
