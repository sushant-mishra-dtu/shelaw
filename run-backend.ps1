# Starts the FastAPI backend on http://127.0.0.1:8000 (auto-reload, SQLite at backend/data/shelaw.db).
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "backend")
$env:PYTHONIOENCODING = "utf-8"
if (-not (Test-Path "data")) { New-Item -ItemType Directory -Path "data" | Out-Null }
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
