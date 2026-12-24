# Starts the Next.js frontend on http://localhost:3000 and proxies /api/py/* to the backend.
# Run .\run-backend.ps1 in another terminal first.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "frontend")
if (-not (Test-Path "node_modules")) { npm.cmd install }
npm.cmd run dev
