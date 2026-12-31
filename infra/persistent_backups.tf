# Litestream writes here. See urbanstats-persistent-data/litestream.yml.
resource "cloudflare_r2_bucket" "persistent_backups" {
  account_id = local.account_id
  name       = "urbanstats-persistent-backups"

  lifecycle {
    prevent_destroy = true
  }
}

# Keeps a compromised server from deleting its own backups. Level 0000 is left out because Litestream lists all
# of it every 30 seconds, so it has to be able to delete those files once they are merged into 0001.
resource "cloudflare_r2_bucket_lock" "persistent_backups" {
  account_id  = local.account_id
  bucket_name = cloudflare_r2_bucket.persistent_backups.name

  rules = [
    for level in ["0001", "0002", "0003", "0009"] : {
      id      = "keep-${level}-30-days"
      enabled = true
      prefix  = "encrypted/${level}/"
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
      # Litestream deletes files after 31 days. This covers a server that is gone.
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
