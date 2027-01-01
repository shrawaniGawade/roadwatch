#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Start RoadWatch with local MongoDB
.DESCRIPTION
    This script starts MongoDB, the backend API, vision service, automation worker, and frontend
    with the local MongoDB database (not Atlas)
#>

Write-Host "🚀 Starting RoadWatch (Local MongoDB)" -ForegroundColor Cyan
Write-Host "=====================================" -ForegroundColor Cyan
Write-Host ""

# Set local MongoDB connection
$env:DATABASE_URL = "mongodb://127.0.0.1:27017/roadwatch"

# Check if MongoDB is running
Write-Host "📊 Checking MongoDB status..." -ForegroundColor Yellow
$mongoProcess = Get-Process mongod -ErrorAction SilentlyContinue

if (-not $mongoProcess) {
    Write-Host "⚠️  MongoDB not running. Starting MongoDB..." -ForegroundColor Yellow
    npm run db:start
    Start-Sleep -Seconds 3
} else {
    Write-Host "✅ MongoDB is running (PID: $($mongoProcess.Id))" -ForegroundColor Green
}

Write-Host ""
Write-Host "🌐 Starting all services..." -ForegroundColor Yellow
Write-Host ""

# Start dev mode (which starts all services)
npm run dev
