param(
  [ValidateSet("all", "nsis", "msi")]
  [string]$Target = "all",
  [switch]$SkipInstall
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

foreach ($tool in "node", "npm", "cargo") {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    throw "'$tool' was not found on PATH. Install it and try again."
  }
}

if (-not $SkipInstall -or -not (Test-Path "node_modules")) {
  Write-Host "Installing JavaScript dependencies..." -ForegroundColor Cyan
  npm ci
  if ($LASTEXITCODE -ne 0) { throw "npm ci failed." }
}

$bundles = if ($Target -eq "all") { "nsis,msi" } else { $Target }
Write-Host "Building release installers ($bundles)..." -ForegroundColor Cyan
npx tauri build --bundles $bundles
if ($LASTEXITCODE -ne 0) { throw "tauri build failed." }

$version = (Get-Content "src-tauri/tauri.conf.json" -Raw | ConvertFrom-Json).version
$bundleDir = "src-tauri/target/release/bundle"
$out = Join-Path $root "release"
New-Item -ItemType Directory -Force $out | Out-Null

$installers = @(Get-ChildItem "$bundleDir/nsis/*.exe", "$bundleDir/msi/*.msi" -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -like "*$version*" })
if ($installers.Count -eq 0) { throw "No installers for version $version were found in $bundleDir." }

foreach ($file in $installers) {
  Copy-Item $file.FullName $out -Force
}

Write-Host ""
Write-Host "Installers for AudioMaz ${version}:" -ForegroundColor Green
Get-ChildItem $out | Where-Object { $_.Name -like "*$version*" } | ForEach-Object {
  "  {0}  ({1:N1} MB)" -f $_.FullName, ($_.Length / 1MB)
}
