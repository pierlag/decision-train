param location string
param azureEndpoint string
param deploymentName string
param tenantId string

var suffix = uniqueString(resourceGroup().id)
var webAppName = 'app-reseau-noel-${suffix}'

resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: 'asp-reseau-noel-${suffix}'
  location: location
  kind: 'linux'
  sku: { name: 'B1', tier: 'Basic' }
  properties: { reserved: true }
}

resource app 'Microsoft.Web/sites@2024-04-01' = {
  name: webAppName
  location: location
  kind: 'app,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'NODE|24-lts'
      appCommandLine: 'npm start'
      alwaysOn: true
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      http20Enabled: true
      appSettings: [
        { name: 'AZURE_ENDPOINT', value: azureEndpoint }
        { name: 'DEPLOYMENT_NAME', value: deploymentName }
        { name: 'AZURE_AUTH_MODE', value: 'entra' }
        { name: 'AZURE_TENANT_ID', value: tenantId }
        { name: 'PUBLIC_HOSTS', value: '${webAppName}.azurewebsites.net' }
        { name: 'SCM_DO_BUILD_DURING_DEPLOYMENT', value: 'false' }
      ]
    }
  }
}

resource ftpPolicy 'Microsoft.Web/sites/basicPublishingCredentialsPolicies@2024-04-01' = {
  parent: app
  name: 'ftp'
  properties: { allow: false }
}

output webAppName string = app.name
output url string = 'https://${app.properties.defaultHostName}'
output principalId string = app.identity.principalId
