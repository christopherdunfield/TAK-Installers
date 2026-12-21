param([Parameter(Mandatory)][string]$Package)
$ErrorActionPreference = 'Stop'
$source = Get-Content -Raw -LiteralPath (Join-Path $Package 'launcher.ps1')
$ast = [scriptblock]::Create($source).Ast
$fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Start-InstallerWizard' }, $true)
. ([scriptblock]::Create($fn.Extent.Text))
$env:TAK_INSTALLER_DATA_DIR = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
[void][IO.Directory]::CreateDirectory($env:TAK_INSTALLER_DATA_DIR)
$ready = Join-Path $env:TAK_INSTALLER_DATA_DIR 'wizard.json'
$script:served = $false
# Substitute a real HTTP request for the interactive browser on the CI worker.
function Open-InstallerBrowser([string]$path) {
    $session = Get-Content -Raw -LiteralPath $path | ConvertFrom-Json
    if ($session.pid -ne $child.Id) { throw 'Unexpected PID' }
    $page = Invoke-WebRequest -UseBasicParsing -Uri $session.url -TimeoutSec 10
    if ($page.Content -notmatch '<title>TAK Installer</title>') { throw 'Missing wizard' }
    if ($page.Content -notmatch 'const TOKEN = "([^"]+)"') { throw 'Missing installer token' }
    $headers = @{ 'x-tak-installer-token' = $Matches[1] }
    $root = Join-Path $env:TAK_INSTALLER_DATA_DIR 'synthetic'
    foreach ($entry in @('docker/Dockerfile.takserver','docker/Dockerfile.takserver-db','tak/CoreConfig.example.xml','tak/certs/makeRootCa.sh','tak/certs/makeCert.sh','tak/version.txt')) {
        $file = Join-Path $root $entry
        [void][IO.Directory]::CreateDirectory((Split-Path $file))
        Set-Content -LiteralPath $file -Value '5.7-RELEASE-32' -Encoding Ascii
    }
    $zip = Join-Path $env:TAK_INSTALLER_DATA_DIR 'test.zip'
    & "$env:SystemRoot\System32\tar.exe" -a -cf $zip -C $root tak docker
    if ($LASTEXITCODE -ne 0) { throw 'Failed to create test archive' }
    $result = Invoke-RestMethod -Uri ($session.url + 'api/package/upload') -Method Post -Headers $headers -ContentType 'application/zip' -InFile $zip -TimeoutSec 45
    if (!$result.supported -or $result.version -ne '5.7-RELEASE-32' -or !(Test-Path -LiteralPath $result.path)) { throw 'Package selection failed' }
    $script:served = $true
    $child.Kill()
    return $true
}
try {
    Start-InstallerWizard (Join-Path $Package 'engine/node.exe') (Join-Path $Package 'app') $ready
    throw 'Missing exit message'
} catch {
    if (-not $script:served -or $_.Exception.Message -notlike 'The installer server stopped*') { throw }
}
if (Test-Path -LiteralPath $ready) { throw 'Stale session file' }
Write-Host 'Packaged wizard served HTTP and reported server termination.'
