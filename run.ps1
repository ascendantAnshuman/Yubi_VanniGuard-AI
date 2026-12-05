param(
    [switch]$SkipBuild,
    [switch]$NoServe
)

$ErrorActionPreference = "Stop"

Write-Host "=== VaaniGuard AI: One-Command Windows Execution ===" -ForegroundColor Cyan

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Initialized .env from .env.example (offline mode)."
}

if (-not $SkipBuild) {
    Write-Host "Building React TypeScript frontend..." -ForegroundColor Yellow
    Push-Location frontend
    if (-not (Test-Path "node_modules")) {
        npm ci
    }
    npm run build
    Pop-Location
}

Write-Host "Running sample evaluation pipeline and invariant verification..." -ForegroundColor Yellow
if ($NoServe) {
    python -m scripts.one_command_run
} else {
    python -m scripts.one_command_run --serve
}
