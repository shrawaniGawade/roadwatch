# Stops the RoadWatch demo (web, API and the isolated MongoDB instance).
$root = $PSScriptRoot

foreach ($port in 3000, 3001) {
  Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique |
    ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
}
Write-Host 'Web and API stopped.' -ForegroundColor Green

Set-Location $root
node scripts/database.mjs stop
if ($LASTEXITCODE -eq 0) { Write-Host 'Database stopped.' -ForegroundColor Green }
