@description('Deployment environment name')
param env string

@description('Azure region')
param location string = resourceGroup().location

@description('VNet address prefix (10.21.0.0/16 for staging, 10.20.0.0/16 for prod)')
param vnetPrefix string

@description('Subnet CIDR for Container Apps Environment (/23)')
param snetAcaPrefix string

@description('Subnet CIDR for Private Endpoints (/24)')
param snetPePrefix string

@description('Subnet CIDR for Azure Functions (/24)')
param snetFuncPrefix string

resource nsgPe 'Microsoft.Network/networkSecurityGroups@2024-01-01' = {
  name: 'nsg-atmoguard-pe-${env}'
  location: location
  properties: {
    securityRules: [
      {
        name: 'AllowPostgresFromAcaAndFunc'
        properties: {
          priority: 100
          direction: 'Inbound'
          access: 'Allow'
          protocol: 'Tcp'
          sourceAddressPrefixes: [snetAcaPrefix, snetFuncPrefix]
          sourcePortRange: '*'
          destinationAddressPrefix: snetPePrefix
          destinationPortRange: '5432'
        }
      }
      {
        name: 'AllowRedisFromAcaAndFunc'
        properties: {
          priority: 110
          direction: 'Inbound'
          access: 'Allow'
          protocol: 'Tcp'
          sourceAddressPrefixes: [snetAcaPrefix, snetFuncPrefix]
          sourcePortRange: '*'
          destinationAddressPrefix: snetPePrefix
          destinationPortRange: '10000'
        }
      }
      {
        name: 'DenyAllOtherInbound'
        properties: {
          priority: 4096
          direction: 'Inbound'
          access: 'Deny'
          protocol: '*'
          sourceAddressPrefix: '*'
          sourcePortRange: '*'
          destinationAddressPrefix: '*'
          destinationPortRange: '*'
        }
      }
    ]
  }
}

resource vnet 'Microsoft.Network/virtualNetworks@2024-01-01' = {
  name: 'vnet-atmoguard-${env}'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [vnetPrefix]
    }
    subnets: [
      {
        name: 'snet-aca'
        properties: {
          addressPrefix: snetAcaPrefix
          delegations: [
            {
              name: 'aca-delegation'
              properties: {
                serviceName: 'Microsoft.App/environments'
              }
            }
          ]
        }
      }
      {
        name: 'snet-pe'
        properties: {
          addressPrefix: snetPePrefix
          networkSecurityGroup: {
            id: nsgPe.id
          }
        }
      }
      {
        name: 'snet-func'
        properties: {
          addressPrefix: snetFuncPrefix
          delegations: [
            {
              name: 'func-delegation'
              properties: {
                serviceName: 'Microsoft.App/environments'
              }
            }
          ]
        }
      }
    ]
  }
}

output vnetId string = vnet.id
output snetAcaId string = vnet.properties.subnets[0].id
output snetPeId string = vnet.properties.subnets[1].id
output snetFuncId string = vnet.properties.subnets[2].id
