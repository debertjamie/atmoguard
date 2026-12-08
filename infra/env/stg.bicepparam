using '../main.bicep'

param env = 'stg'
param location = 'indonesiacentral'
param vnetPrefix = '10.21.0.0/16'
param snetAcaPrefix = '10.21.0.0/23'
param snetPePrefix = '10.21.2.0/24'
param snetFuncPrefix = '10.21.3.0/24'
param internalIngress = false

// Sertifikat terkelola dibuat sekali lewat `az containerapp hostname bind`. Harus tercantum di sini,
// kalau tidak deploy Infra berikutnya menghapus domainnya.
param webCustomDomains = [
  {
    name: 'atmoguard.debertjamie.com'
    certificateId: '/subscriptions/42ce8187-0c9c-44df-aa6a-3a3364730fee/resourceGroups/rg-atmoguard-stg/providers/Microsoft.App/managedEnvironments/cae-atmoguard-stg/managedCertificates/mc-cae-atmoguard--atmoguard-debert-8328'
    bindingType: 'SniEnabled'
  }
]
param apiCustomDomains = [
  {
    name: 'api.atmoguard.debertjamie.com'
    certificateId: '/subscriptions/42ce8187-0c9c-44df-aa6a-3a3364730fee/resourceGroups/rg-atmoguard-stg/providers/Microsoft.App/managedEnvironments/cae-atmoguard-stg/managedCertificates/mc-cae-atmoguard--api-atmoguard-de-7689'
    bindingType: 'SniEnabled'
  }
]
// Diisi dari GitHub Secrets environment staging (lihat .github/workflows/infra.yml).
param apiSecrets = {
  'clerk-secret-key': readEnvironmentVariable('CLERK_SECRET_KEY', '')
  'supabase-url': readEnvironmentVariable('SUPABASE_URL', '')
  'supabase-service-role-key': readEnvironmentVariable('SUPABASE_SERVICE_ROLE_KEY', '')
  // Tidak dipakai kode lagi, tetapi revisi API yang aktif masih merujuknya. Azure menolak menghapusnya.
  'wa-encryption-key': readEnvironmentVariable('WA_ENCRYPTION_KEY', '')
  'vapid-public-key': readEnvironmentVariable('VAPID_PUBLIC_KEY', '')
  'vapid-private-key': readEnvironmentVariable('VAPID_PRIVATE_KEY', '')
  'cron-secret': readEnvironmentVariable('CRON_SECRET', '')
  'firms-map-key': readEnvironmentVariable('FIRMS_MAP_KEY', '')
}
