resource "render_postgres" "db" {
  name          = "${var.app_name}-db"
  plan          = var.db_plan
  region        = var.region
  version       = "16" # pgvector is available on Postgres 13+
  database_name = "jamie"
  database_user = "jamie"
  disk_size_gb  = var.db_disk_gb

  # Empty list = only services on Render's private network can connect.
  ip_allow_list = [
    for cidr in var.db_allowed_cidrs : {
      cidr_block  = cidr
      description = "manual access"
    }
  ]
}

resource "render_web_service" "app" {
  name              = var.app_name
  plan              = var.web_plan
  region            = var.region
  health_check_path = "/api/health"

  # Render clones the repo and builds ./Dockerfile itself - no registry needed.
  runtime_source = {
    docker = {
      repo_url            = var.repo_url
      branch              = var.branch
      dockerfile_path     = "./Dockerfile"
      context             = "."
      auto_deploy_trigger = "commit" # redeploy on every push to the branch
    }
  }

  env_vars = {
    NODE_ENV = { value = "production" }

    # Private-network URL, so database traffic never leaves Render.
    DATABASE_URL = { value = render_postgres.db.connection_info.internal_connection_string }

    # Small Render plans have no shell, so the app loads the transcripts itself on first boot.
    # Already-loaded episodes are skipped, so leaving this on is harmless.
    INGEST_ON_START = { value = "true" }
  }
}
