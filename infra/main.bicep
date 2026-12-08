targetScope = 'resourceGroup'

@description('Environment name (stg or prod)')
@allowed(['stg', 'prod'])
param env string

@description('Azure region')
param location string = resourceGroup().location

@description('VNet CIDR')
param vnetPrefix string

@description('ACA subnet CIDR')
param snetAcaPrefix string

@description('Private endpoint subnet CIDR')
param snetPePrefix string

@description('Functions subnet CIDR')
param snetFuncPrefix string

@description('Container image for backend API')
param backendImage string = 'mcr.microsoft.com/azuredocs/containerapps-helloworld:latest'

@description('Container image for frontend web')
param frontendImage string = 'mcr.microsoft.com/azuredocs/containerapps-helloworld:latest'

@description('Container image for the ML service')
param mlImage string = 'mcr.microsoft.com/azuredocs/containerapps-helloworld:latest'

@description('Use internal ingress for ACA (false for staging budget profile)')
param internalIngress bool = false

@description('Custom domains of the web app: [{ name, certificateId, bindingType }]')
param webCustomDomains array = []

@description('Custom domains of the API: [{ name, certificateId, bindingType }]')
param apiCustomDomains array = []

@description('Backend secrets, keyed by lowercase-dashed name')
@secure()
param apiSecrets object = {}

var suffix = uniqueString(resourceGroup().id)

resource acr 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: 'acratmoguard${env}${take(suffix, 6)}'
  location: location
  sku: {
    name: 'Basic'
  }
  properties: {
    adminUserEnabled: false
  }
}

resource keyVault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: 'kv-atmoguard-${env}-${take(suffix, 6)}'
  location: location
  properties: {
    sku: {
      family: 'A'
      name: 'standard'
    }
    tenantId: subscription().tenantId
    enableRbacAuthorization: true
  }
}

module network 'modules/network.bicep' = {
  name: 'network-${env}'
  params: {
    env: env
    location: location
    vnetPrefix: vnetPrefix
    snetAcaPrefix: snetAcaPrefix
    snetPePrefix: snetPePrefix
    snetFuncPrefix: snetFuncPrefix
  }
}

module monitoring 'modules/monitoring.bicep' = {
  name: 'monitoring-${env}'
  params: {
    env: env
    location: location
  }
}

module aca 'modules/aca.bicep' = {
  name: 'aca-${env}'
  params: {
    env: env
    location: location
    snetAcaId: network.outputs.snetAcaId
    logAnalyticsId: monitoring.outputs.logAnalyticsId
    appInsightsConnectionString: monitoring.outputs.appInsightsConnectionString
    acrLoginServer: acr.properties.loginServer
    backendImage: backendImage
    frontendImage: frontendImage
    mlImage: mlImage
    internalIngress: internalIngress
    acrName: acr.name
    webCustomDomains: webCustomDomains
    apiCustomDomains: apiCustomDomains
    apiSecrets: apiSecrets
  }
}

output acrLoginServer string = acr.properties.loginServer
output keyVaultUri string = keyVault.properties.vaultUri
output apiFqdn string = aca.outputs.apiFqdn
output webFqdn string = aca.outputs.webFqdn
