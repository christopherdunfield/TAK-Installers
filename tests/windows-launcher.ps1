# Load the browser function without starting Docker or the prerequisite installer.
$ErrorActionPreference = 'Stop'
$source = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot '../packaging/windows/launcher.ps1')
$ast = [scriptblock]::Create($source).Ast
$fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Open-InstallerBrowser' }, $true)
. ([scriptblock]::Create($fn.Extent.Text))

function Get-Process([int]$Id) {
    if ($Id -ne 42) { throw 'No such process' }
    return @{ ProcessName = 'node' }
}
function Start-Process($FilePath, $ArgumentList, $ErrorAction) {
    $script:opened += $FilePath
    if ($script:failFirst -and !$ArgumentList) { throw 'Simulated browser launch failure' }
    if ($ArgumentList) { $script:opened += $ArgumentList }
}
$path = [IO.Path]::GetTempFileName()
try {
    $opened = @()
    foreach ($port in 17890, 17891, 17919) {
        $url = "http://127.0.0.1:$port/"
        @{ pid = 42; url = $url } | ConvertTo-Json | Set-Content -LiteralPath $path
        if (!(Open-InstallerBrowser $path) -or $opened[-1] -ne $url) { throw 'Wrong wizard address' }
    }
    if ($opened.Count -ne 3) { throw 'Duplicate browser launch' }
    $failFirst = $true
    if (!(Open-InstallerBrowser $path) -or $opened[-2] -notlike '*explorer.exe' -or $opened[-1] -ne $url) { throw 'Fallback failed' }
    $opened = @()
    foreach ($invalid in @(@{pid=42;url='https://example.invalid/'}, @{pid=42;url='http://127.0.0.1:17920/'}, @{pid=41;url=$url})) {
        $invalid | ConvertTo-Json | Set-Content -LiteralPath $path
        if (Open-InstallerBrowser $path) { throw 'Invalid session accepted' }
    }
    if ($opened.Count) { throw 'Invalid session opened' }
} finally { Remove-Item -LiteralPath $path }
