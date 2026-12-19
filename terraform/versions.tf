terraform {
  required_version = ">= 1.5.0"

  required_providers {
    render = {
      source  = "render-oss/render"
      version = "~> 1.9"
    }
  }
}

# Credentials come from the environment, so nothing secret lives in these files:
#   export RENDER_API_KEY="rnd_..."      (Render dashboard -> Account Settings -> API Keys)
#   export RENDER_OWNER_ID="usr-..."     (or "tea-..." for a team; shown in the dashboard URL)
provider "render" {}
