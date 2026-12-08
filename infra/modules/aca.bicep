@description('Deployment environment name')
param env string

@description('Azure region')
param location string = resourceGroup().location

@description('Container Apps subnet ID')
param snetAcaId string

@description('Log Analytics Workspace ID')
param logAnalyticsId string

@description('App Insights connection string')
param appInsightsConnectionString string

@description('ACR login server')
param acrLoginServer string

@description('Backend container image tag')
param backendImage string

@description('Frontend container image tag')
param frontendImage string

@description('ML service container image tag')
param mlImage string

@description('Internal only ingress for production; public for staging budget profile')
param internalIngress bool = false

@description('Registry that both apps pull images from')
param acrName string

@description('Custom domains of the web app. Must be listed here, or a redeploy removes them')
param webCustomDomains array = []

@description('Custom domains of the API. Must be listed here, or a redeploy removes them')
param apiCustomDomains array = []

@description('Backend secrets, keyed by lowercase-dashed name. clerk-secret-key becomes CLERK_SECRET_KEY')
@secure()
param apiSecrets object = {}

var filledSecrets = filter(items(apiSecrets), s => !empty(s.value))
var webOrigins = concat(
  ['https://ca-atmoguard-web-${env}.${acaEnv.properties.defaultDomain}'],
  map(webCustomDomains, d => 'https://${d.name}')
)
var acrPullRoleId = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '7f951dda-4ed3-4680-a7ca-43fe172d538d')

resource acr 'Microsoft.ContainerRegistry/registries@2023-07-01' existing = {
  name: acrName
}

// Identitas terpisah, karena izin mengambil image harus ada sebelum aplikasi dibuat.
resource pullIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'id-atmoguard-pull-${env}'
  location: location
}

resource acrPull 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(acr.id, pullIdentity.id, acrPullRoleId)
  scope: acr
  properties: {
    roleDefinitionId: acrPullRoleId
    principalId: pullIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource acaEnv 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: 'cae-atmoguard-${env}'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: reference(logAnalyticsId, '2023-09-01').customerId
        sharedKey: listKeys(logAnalyticsId, '2023-09-01').primarySharedKey
      }
    }
    vnetConfiguration: {
      infrastructureSubnetId: snetAcaId
      internal: internalIngress
    }
    // Wajib karena subnet didelegasikan ke Microsoft.App/environments.
    workloadProfiles: [
      { name: 'Consumption', workloadProfileType: 'Consumption' }
    ]
  }
}

resource apiApp 'Microsoft.App/containerApps@2024-03-01' = {
  name: 'ca-atmoguard-api-${env}'
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${pullIdentity.id}': {}
    }
  }
  dependsOn: [acrPull]
  properties: {
    managedEnvironmentId: acaEnv.id
    configuration: {
      activeRevisionsMode: 'Multiple'
      secrets: map(filledSecrets, s => { name: s.key, value: s.value })
      ingress: {
        external: true
        targetPort: 5000
        transport: 'http'
        customDomains: apiCustomDomains
      }
      registries: [
        {
          server: acrLoginServer
          identity: pullIdentity.id
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'api'
          image: backendImage
          resources: {
            cpu: json('0.25')
            memory: '0.5Gi'
          }
          env: concat(
            [
              { name: 'PORT', value: '5000' }
              { name: 'CORS_ORIGIN', value: join(webOrigins, ',') }
              { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: appInsightsConnectionString }
              // Service ML hanya bisa dipanggil dari dalam environment yang sama.
              { name: 'ML_URL', value: 'http://${mlApp.name}' }
            ],
            map(filledSecrets, s => { name: toUpper(replace(s.key, '-', '_')), secretRef: s.key })
          )
        }
      ]
      scale: {
        minReplicas: 0
        maxReplicas: 2
      }
    }
  }
}

// Proyeksi AQI 3 jam (apps/ml). Ingress internal: tidak terbuka ke internet, hanya dipanggil API.
resource mlApp 'Microsoft.App/containerApps@2024-03-01' = {
  name: 'ca-atmoguard-ml-${env}'
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${pullIdentity.id}': {}
    }
  }
  dependsOn: [acrPull]
  properties: {
    managedEnvironmentId: acaEnv.id
    configuration: {
      activeRevisionsMode: 'Multiple'
      ingress: {
        external: false
        targetPort: 8000
        transport: 'http'
      }
      registries: [
        {
          server: acrLoginServer
          identity: pullIdentity.id
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'ml'
          image: mlImage
          resources: {
            cpu: json('0.5')
            memory: '1Gi'
          }
        }
      ]
      scale: {
        minReplicas: 0
        maxReplicas: 1
      }
    }
  }
}

resource webApp 'Microsoft.App/containerApps@2024-03-01' = {
  name: 'ca-atmoguard-web-${env}'
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${pullIdentity.id}': {}
    }
  }
  dependsOn: [acrPull]
  properties: {
    managedEnvironmentId: acaEnv.id
    configuration: {
      activeRevisionsMode: 'Multiple'
      ingress: {
        external: true
        targetPort: 3000
        transport: 'http'
        customDomains: webCustomDomains
      }
      registries: [
        {
          server: acrLoginServer
          identity: pullIdentity.id
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'web'
          image: frontendImage
          resources: {
            cpu: json('0.25')
            memory: '0.5Gi'
          }
          env: [
            { name: 'PORT', value: '3000' }
            { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: appInsightsConnectionString }
          ]
        }
      ]
      scale: {
        minReplicas: 0
        maxReplicas: 2
      }
    }
  }
}

output acaEnvId string = acaEnv.id
output apiFqdn string = apiApp.properties.configuration.ingress.fqdn
output webFqdn string = webApp.properties.configuration.ingress.fqdn
