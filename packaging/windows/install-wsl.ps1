$ErrorActionPreference = 'Stop'
# This helper alone is elevated. Never launch the TAK application from here.
try {
    & "$env:SystemRoot\System32\wsl.exe" --install --no-distribution --web-download
    if ($LASTEXITCODE -notin @(0, 3010)) { exit $LASTEXITCODE }
    if ($LASTEXITCODE -eq 0) {
        & "$env:SystemRoot\System32\wsl.exe" --update --web-download
        if ($LASTEXITCODE -notin @(0, 3010)) { exit $LASTEXITCODE }
    }
    # Windows feature activation can require a restart even when WSL returns 0.
    # Let the operator restart; do not reboot or shut down existing workloads.
    exit 3010
} catch { Write-Error $_; exit 1 }
