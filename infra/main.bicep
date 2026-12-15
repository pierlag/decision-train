targetScope = 'subscription'

@description('Region for the new App Service. Defaults to the subscription deployment location.')
param location string = deployment().location

@description('Resource group for the new App Service.')
param resourceGroupName string

@description('HTTPS resource endpoint for your existing Foundry account, without a project path.')
param azureEndpoint string

@description('Name of your Microsoft-Decision-1.1 deployment.')
param deploymentName string

@description('Name of the existing Foundry account in this subscription.')
param foundryAccountName string

@description('Resource group containing that Foundry account.')
param foundryResourceGroup string

resource rg 'Microsoft.Resources/resourceGroups@2024-03-01' = {
  name: resourceGroupName
  location: location
  tags: { app: 'decision-train' }
}

module web 'web.bicep' = {
  name: 'decision-train-web'
  scope: rg
  params: {
    location: location
    azureEndpoint: azureEndpoint
    deploymentName: deploymentName
    tenantId: tenant().tenantId
  }
}

module foundryRole 'foundry-role.bicep' = {
  name: 'decision-train-foundry-role'
  scope: resourceGroup(foundryResourceGroup)
  params: {
    foundryAccountName: foundryAccountName
    principalId: web.outputs.principalId
  }
}

output resourceGroupName string = rg.name
output webAppName string = web.outputs.webAppName
output url string = web.outputs.url
