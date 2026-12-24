# RoadWatch demo launcher (Windows)
#
#   powershell -ExecutionPolicy Bypass -File .\start-demo.ps1
#
# Starts the isolated PostgreSQL cluster, the API and the web UI.
# The vision (AI inference) service is NOT started: the front-end demo does not
# need it, and this machine's policy blocks the Python virtual environment.
# Uploads still work and stay queued; the UI shows "Road model is not ready".

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$pgBin = 'C:\Program Files\PostgreSQL\18\bin'
$pgData = 'C:\Users\shraw\roadwatch-pgdata'
$logs = Join-Path $root '.local'
New-Item -ItemType Directory -Force -Path $logs | Out-Null

# --- 1. PostgreSQL (isolated cluster, port 55432) -------------------------
# Git Bash DLLs on PATH crash the postgres backend, so use a clean PATH here.
$env:Path = "$pgBin;C:\Windows\system32;C:\Windows"
& "$pgBin\pg_ctl.exe" -D $pgData status *> $null
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Starting PostgreSQL...' -ForegroundColor Cyan
  & "$pgBin\pg_ctl.exe" -D $pgData -l "$pgData\server.log" -o "-h 127.0.0.1 -p 55432" start | Out-Null
  Start-Sleep -Seconds 4
}
& "$pgBin\pg_isready.exe" -h 127.0.0.1 -p 55432 | Out-Null
if ($LASTEXITCODE -ne 0) { throw "PostgreSQL did not start. See $pgData\server.log" }

# --- 2. Node environment ---------------------------------------------------
$env:Path = "C:\Program Files\nodejs;C:\Windows\system32;C:\Windows"
Set-Location $root

# Leave the built API alone if it is already running on 3001.
function Test-Port([int]$port) {
  $c = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  return [bool]$c
}

# --- 3. API ---------------------------------------------------------------
if (-not (Test-Port 3001)) {
  Write-Host 'Building API...' -ForegroundColor Cyan
  npm run build -w @roadwatch/domain  | Out-Null
  npm run build -w @roadwatch/storage | Out-Null
  npm run build -w @roadwatch/api     | Out-Null

  Write-Host 'Starting API on port 3001...' -ForegroundColor Cyan
  # Load .env without printing secrets, then start the compiled API.
  Get-Content "$root\.env" | ForEach-Object {
    if ($_ -match '^([A-Z0-9_]+)=(.*)$') { Set-Item -Path ("env:" + $matches[1]) -Value $matches[2] }
  }
  $env:WORKER_ENABLED = 'false'   # no vision service in this demo
  $env:NODE_ENV = 'development'
  $env:PORT = '3001'
  Start-Process node -ArgumentList 'apps/api/dist/main.js' -WorkingDirectory $root `
    -RedirectStandardOutput "$logs\api.log" -RedirectStandardError "$logs\api.err.log" | Out-Null

  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 1000
    try {
      if ((Invoke-WebRequest 'http://127.0.0.1:3001/v1/health' -TimeoutSec 2 -UseBasicParsing).StatusCode -eq 200) { break }
    } catch { }
  }
}
Write-Host 'API ready.' -ForegroundColor Green

# --- 4. Web UI ------------------------------------------------------------
if (-not (Test-Port 3000)) {
  # MapLibre workers are copied into public/ by the predev step.
  Copy-Item "$root\node_modules\maplibre-gl\dist\maplibre-gl-worker.mjs",`
            "$root\node_modules\maplibre-gl\dist\maplibre-gl-shared.mjs" `
            "$root\apps\web\public\maplibre\" -Force -ErrorAction SilentlyContinue

  Write-Host 'Starting web UI on port 3000 (first load takes ~20s)...' -ForegroundColor Cyan
  Start-Process node `
    -ArgumentList '..\..\node_modules\next\dist\bin\next', 'dev', '--hostname', '0.0.0.0', '--port', '3000' `
    -WorkingDirectory "$root\apps\web" `
    -RedirectStandardOutput "$logs\web.log" -RedirectStandardError "$logs\web.err.log" | Out-Null

  for ($i = 0; $i -lt 120; $i++) {
    Start-Sleep -Milliseconds 1000
    try {
      if ((Invoke-WebRequest 'http://localhost:3000/login' -TimeoutSec 2 -UseBasicParsing).StatusCode -eq 200) { break }
    } catch { }
  }
}

Write-Host ''
Write-Host '=========================================================' -ForegroundColor Green
Write-Host '  RoadWatch demo is ready' -ForegroundColor Green
Write-Host ''
Write-Host '  Open:        http://localhost:3000' -ForegroundColor White
Write-Host '  Credentials: .local\credentials.txt' -ForegroundColor White
Write-Host '=========================================================' -ForegroundColor Green
Write-Host ''
Write-Host 'Logs: .local\api.log, .local\web.log' -ForegroundColor DarkGray
Write-Host 'Stop everything:  powershell -File .\stop-demo.ps1' -ForegroundColor DarkGray
//ucpkwDxOU8iCBxbjC2tMVNZd_BXrxM1Lstp3qbpjBf4
