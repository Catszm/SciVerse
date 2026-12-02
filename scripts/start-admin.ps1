param([string]$AdminUsername, [string]$DatabasePath = './data/sciverse.db')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
if ([string]::IsNullOrWhiteSpace($AdminUsername)) {
    $AdminUsername = Read-Host 'Enter your existing registered username for administrator access'
}
if ([string]::IsNullOrWhiteSpace($AdminUsername)) { throw 'An existing registered username is required.' }
$env:SCIVERSE_DATABASE_PATH = $DatabasePath
$env:SCIVERSE_ADMIN_USER = $AdminUsername.Trim()
& (Join-Path $PSScriptRoot 'backend.ps1') run
exit $LASTEXITCODE
