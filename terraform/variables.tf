variable "app_name" {
  description = "Name of the web service (also the prefix of the database name)."
  type        = string
  default     = "pull-that-up-jamie"
}

variable "repo_url" {
  description = "GitHub repository Render builds the Dockerfile from. Must be public, or connected to your Render account."
  type        = string
  default     = "https://github.com/mohamedkrouf/pull-that-up-jamie"
}

variable "branch" {
  description = "Git branch to deploy."
  type        = string
  default     = "main"
}

variable "region" {
  description = "Render region. The web service and database must share it. One of: frankfurt, ohio, oregon, singapore, virginia."
  type        = string
  default     = "frankfurt"
}

variable "web_plan" {
  description = "Web service plan. The Terraform provider has no 'free' web plan; 'starter' (512 MB) is the smallest."
  type        = string
  default     = "starter"
}

variable "db_plan" {
  description = "Postgres plan. 'free' works but Render deletes free databases after ~30 days (+14 days grace); 'basic_256mb' is the smallest paid plan."
  type        = string
  default     = "basic_256mb"
}

variable "db_disk_gb" {
  description = "Postgres disk size in GB. Leave null to use the plan's default. The data needs roughly 0.1 GB."
  type        = number
  default     = null
}

variable "db_allowed_cidrs" {
  description = "IPs allowed to reach the database from outside Render, e.g. [\"203.0.113.7/32\"]. Empty (default) = private network only."
  type        = list(string)
  default     = []
}
