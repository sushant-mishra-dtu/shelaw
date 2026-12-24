# Runs the backend pytest suite, then the frontend type-check + production build.
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

Push-Location (Join-Path $root "backend")
try {
  $env:PYTHONIOENCODING = "utf-8"
  python -m pytest -q
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  Pop-Location
}

Push-Location (Join-Path $root "frontend")
try {
  npm.cmd run build
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  Pop-Location
}

Write-Host "All backend tests and the frontend production build passed."
