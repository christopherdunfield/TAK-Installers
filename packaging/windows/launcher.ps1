param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$packageRoot = $PSScriptRoot
$dataRoot = Join-Path $env:LOCALAPPDATA 'TAKInstaller'
$node = Join-Path $packageRoot 'engine\node.exe'
$app = Join-Path $packageRoot 'app'
$dockerDownload = 'https://desktop.docker.com/win/main/amd64/Docker%20Desktop%20Installer.exe'

function Open-InstallerBrowser([string]$readyPath) {
    try {
        $session = Get-Content -Raw -LiteralPath $readyPath -ErrorAction Stop | ConvertFrom-Json
        $url = [string]$session.url
        if ($url -cnotmatch '\Ahttp://127\.0\.0\.1:(1789[0-9]|179[01][0-9])/\z') { return $false }
        $server = Get-Process -Id ([int]$session.pid) -ErrorAction Stop
        if ($server.ProcessName -ne 'node') { return $false }
    } catch { return $false }

    Write-Host "Opening TAK Installer in your default browser. If it does not open, visit $url"
    try { Start-Process -FilePath $url -ErrorAction Stop }
    catch {
        try { Start-Process -FilePath "$env:SystemRoot\explorer.exe" -ArgumentList $url -ErrorAction Stop }
        catch { Write-Warning "Windows could not open the default browser. Open $url manually."; return $false }
    }
    return $true
}

function Start-InstallerWizard([string]$node, [string]$app, [string]$readyPath) {
    $env:TAK_INSTALLER_READY_FILE = $readyPath
    $env:TAK_INSTALLER_NO_BROWSER = '1'
    if (Test-Path -LiteralPath $readyPath) { Remove-Item -LiteralPath $readyPath -Force }
    # Inherit the console directly. A browser error must never stop the wizard.
    $child = Start-Process -FilePath $node -ArgumentList 'dist/src/installer/server.js' -WorkingDirectory $app -NoNewWindow -PassThru
    try {
        $opened = $false
        $deadline = [DateTime]::UtcNow.AddSeconds(30)
        while (-not $child.WaitForExit(200)) {
            if (Test-Path -LiteralPath $readyPath) {
                try { $info = Get-Content -LiteralPath $readyPath -Raw | ConvertFrom-Json }
                catch { $info = $null }
                if ($info.pid -eq $child.Id) {
                    $opened = Open-InstallerBrowser $readyPath
                    break
                }
            }
            if ([DateTime]::UtcNow -gt $deadline) { break }
        }
        if (-not $child.HasExited) {
            if (-not $opened) { Write-Warning 'Use the local address printed by the wizard when ready.' }
            while (-not $child.WaitForExit(500)) { }
        }
        throw "The installer server stopped (exit code $($child.ExitCode)). Check the messages above."
    } finally {
        if (-not $child.HasExited) { $child.Kill() }
        $child.Dispose()
        Remove-Item -LiteralPath $readyPath -Force -ErrorAction SilentlyContinue
    }
}

function Get-PayloadHash([string]$path) {
    $stream = [IO.File]::OpenRead($path)
    $algorithm = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-', '') }
    finally { $algorithm.Dispose(); $stream.Dispose() }
}

function Get-DockerPaths {
    $roots = @(
        (Join-Path $env:ProgramFiles 'Docker\Docker'),
        (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Docker\Docker')
    )
    foreach ($root in $roots) {
        $desktop = Join-Path $root 'Docker Desktop.exe'
        $cli = Join-Path $root 'resources\bin\docker.exe'
        if ([IO.File]::Exists($desktop) -and [IO.File]::Exists($cli)) {
            return @{ Desktop = $desktop; Cli = $cli }
        }
    }
    return $null
}

function Get-DockerState($docker) {
    if ($null -eq $docker) { return $false }
    # Use bundled Node to put a deadline on Docker CLI calls.
    & $node (Join-Path $packageRoot 'prerequisites.cjs') docker $docker.Cli
    return $LASTEXITCODE -eq 0
}

function Get-WslReady {
    $wsl = Join-Path $env:SystemRoot 'System32\wsl.exe'
    if (-not [IO.File]::Exists($wsl)) { return $false }
    & $node (Join-Path $packageRoot 'prerequisites.cjs') wsl $wsl
    return $LASTEXITCODE -eq 0
}

function Assert-Payload {
    if (-not [IO.File]::Exists($node)) { throw 'Extract the complete ZIP before launching. The bundled Node runtime is missing.' }
    $manifest = Get-Content -LiteralPath (Join-Path $packageRoot 'package-manifest.json') -Raw | ConvertFrom-Json
    foreach ($file in $manifest.files) {
        $full = [IO.Path]::GetFullPath((Join-Path $packageRoot $file.path))
        if (-not $full.StartsWith($packageRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
            throw 'Invalid package manifest path.'
        }
        if (-not [IO.File]::Exists($full) -or (Get-PayloadHash $full) -ne $file.sha256) {
            throw "Package integrity check failed: $($file.path). Extract a fresh copy."
        }
    }
}

try {
    $architecture = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
    if ($architecture -ne 'AMD64') { throw 'This package requires x64 Windows. ARM64 and 32-bit Windows are not supported.' }
    $windows = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
    if ($windows.InstallationType -ne 'Client') { throw 'This package supports Windows desktop editions, not Windows Server.' }
    $build = [int]$windows.CurrentBuildNumber
    if ($build -lt 19045 -or ($build -ge 22000 -and $build -lt 22631)) {
        throw 'Update Windows before setup. See Docker Desktop Windows requirements in START HERE.txt.'
    }
    Write-Host 'TAK Installer - checking package integrity...'
    Assert-Payload
    $docker = Get-DockerPaths
    $ready = Get-DockerState $docker
    $wslReady = if ($ready) { $true } else { Get-WslReady }
    if ($CheckOnly) {
        [pscustomobject]@{ PackageValid = $true; NodeBundled = $true; DockerInstalled = ($null -ne $docker); LinuxEngineReady = $ready; WslReady = $wslReady } | ConvertTo-Json -Compress
        exit 0
    }

    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $readyPath = Join-Path $dataRoot "wizard-$([Diagnostics.Process]::GetCurrentProcess().SessionId).json"
    $mutex = [Threading.Mutex]::new($false, "Local\TAKInstaller-$sid")
    if (-not $mutex.WaitOne(0)) {
        if (-not (Open-InstallerBrowser $readyPath)) {
            throw 'Another TAK Installer launcher is active. Check its original window for the address. If it is an older version, close it after any deployment finishes, then retry.'
        }
        exit 0
    }
    try {
        if (-not $ready -and -not $wslReady) {
            Write-Host 'Installing or updating Windows Subsystem for Linux. Approve the Windows administrator prompt.'
            $helper = Join-Path $packageRoot 'install-wsl.ps1'
            $setup = Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $helper + '"'))
            if ($setup.ExitCode -eq 3010) {
                Write-Host 'WSL setup completed. Restart Windows, then double-click Start TAK Installer again. Your files are preserved.'
                exit 3010
            }
            throw "WSL setup did not finish (exit $($setup.ExitCode)). Check Windows updates, virtualization, and administrator access."
        }
        if ($null -eq $docker) {
            [void][IO.Directory]::CreateDirectory((Join-Path $dataRoot 'downloads'))
            $installer = Join-Path $dataRoot 'downloads\Docker Desktop Installer.exe'
            Write-Host 'Downloading Docker Desktop from Docker. This may take several minutes...'
            [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest -UseBasicParsing -Uri $dockerDownload -OutFile $installer -TimeoutSec 1800
            Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1') -ErrorAction Stop
            $signature = Get-AuthenticodeSignature -LiteralPath $installer
            if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'O="?Docker(?:,?\s+Inc\.?)?"?(?:,|$)') {
                throw 'Docker installer signature could not be verified. Setup stopped; no downloaded installer was run.'
            }
            Write-Host 'Starting official Docker Desktop setup. Complete its prompts and review its agreement.'
            # Do not accept license terms on behalf of the recipient.
            $setup = Start-Process -FilePath $installer -Wait -PassThru -ArgumentList @('install', '--user', '--backend=wsl-2')
            if ($setup.ExitCode -in @(3010, 1641)) { Write-Host 'Restart Windows, then launch this package again.'; exit 3010 }
            if ($setup.ExitCode -ne 0) { throw "Docker Desktop setup stopped (exit $($setup.ExitCode)). Launch again when ready." }
            $docker = Get-DockerPaths
            if ($null -eq $docker) { throw 'Docker setup finished, but its program files were not found. Restart Windows and launch again.' }
        }
        $env:PATH = (Split-Path $docker.Cli) + ';' + $env:PATH
        if (-not $ready) {
            Write-Host 'Starting Docker Desktop. Review its first-run prompts; this launcher does not accept agreements for you.'
            Start-Process -FilePath $docker.Desktop | Out-Null
            $deadline = [DateTime]::UtcNow.AddMinutes(5)
            while ([DateTime]::UtcNow -lt $deadline) {
                if (Get-DockerState $docker) { $ready = $true; break }
                Start-Sleep -Seconds 3
            }
            if (-not $ready) { throw 'Docker Linux engine did not become ready. Finish Docker prompts, use Linux containers, check hardware virtualization, then launch again.' }
        }
        & $node (Join-Path $packageRoot 'prerequisites.cjs') compose $docker.Cli
        if ($LASTEXITCODE -ne 0) { throw 'Docker Compose 2.17 or newer is required. Update Docker Desktop, then launch again.' }
        [void][IO.Directory]::CreateDirectory($dataRoot)
        $env:TAK_INSTALLER_DATA_DIR = $dataRoot
        Write-Host "Private deployment data: $dataRoot"
        Write-Host 'Starting TAK Installer. Keep this window open until installation and downloads are finished.'
        Start-InstallerWizard $node $app $readyPath
    } finally { $mutex.ReleaseMutex(); $mutex.Dispose() }
} catch {
    Write-Host "Setup needs attention: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host 'Correct the issue, then double-click Start TAK Installer again. Setup never forces a reboot.'
    exit 1
}
