# Stops the RoadWatch demo (web, API and the isolated PostgreSQL cluster).
$pgBin = 'C:\Program Files\PostgreSQL\18\bin'
$pgData = 'C:\Users\shraw\roadwatch-pgdata'

foreach ($port in 3000, 3001) {
  Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique |
    ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
}
Write-Host 'Web and API stopped.' -ForegroundColor Green

$env:Path = "$pgBin;C:\Windows\system32;C:\Windows"
& "$pgBin\pg_ctl.exe" -D $pgData stop -m fast *> $null
if ($LASTEXITCODE -eq 0) { Write-Host 'Database stopped.' -ForegroundColor Green }
