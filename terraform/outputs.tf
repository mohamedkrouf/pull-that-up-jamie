output "app_url" {
  description = "Public URL of the deployed app."
  value       = render_web_service.app.url
}

output "database_external_url" {
  description = "Connection string for use from your own machine (needs db_allowed_cidrs). Run: terraform output -raw database_external_url"
  value       = render_postgres.db.connection_info.external_connection_string
  sensitive   = true
}
