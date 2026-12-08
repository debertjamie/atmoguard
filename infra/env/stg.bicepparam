using '../main.bicep'

param env = 'stg'
param location = 'indonesiacentral'
param vnetPrefix = '10.21.0.0/16'
param snetAcaPrefix = '10.21.0.0/23'
param snetPePrefix = '10.21.2.0/24'
param snetFuncPrefix = '10.21.3.0/24'
param internalIngress = false
// Diisi dari GitHub Secrets environment staging (lihat .github/workflows/infra.yml).
param apiSecrets = {
  'clerk-secret-key': readEnvironmentVariable('CLERK_SECRET_KEY', '')
  'supabase-url': readEnvironmentVariable('SUPABASE_URL', '')
  'supabase-service-role-key': readEnvironmentVariable('SUPABASE_SERVICE_ROLE_KEY', '')
  'wa-encryption-key': readEnvironmentVariable('WA_ENCRYPTION_KEY', '')
  'vapid-public-key': readEnvironmentVariable('VAPID_PUBLIC_KEY', '')
  'vapid-private-key': readEnvironmentVariable('VAPID_PRIVATE_KEY', '')
  'cron-secret': readEnvironmentVariable('CRON_SECRET', '')
  'firms-map-key': readEnvironmentVariable('FIRMS_MAP_KEY', '')
}
