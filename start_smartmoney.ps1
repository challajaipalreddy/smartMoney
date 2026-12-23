$ErrorActionPreference = "Stop"
$backendDir = Join-Path $PSScriptRoot "backend"
Set-Location $backendDir
Write-Host "Starting SmartMoney on http://127.0.0.1:8000 ..."
& ".\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
