using '../main.bicep'

param env = 'stg'
param location = 'southeastasia'
param vnetPrefix = '10.21.0.0/16'
param snetAcaPrefix = '10.21.0.0/23'
param snetPePrefix = '10.21.2.0/24'
param snetFuncPrefix = '10.21.3.0/24'
param internalIngress = false
