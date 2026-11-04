param(
    [Parameter(Mandatory = $true)]
    [string]$DeploymentRoot,

    [Parameter(Mandatory = $true)]
    [string]$TakPackageRoot,

    [string]$ServerHost = "localhost",
    [int]$ClientPort = 8089,
    [string]$DeploymentName = "tak-local-001",
    [string[]]$Users = @("takadmin001", "takuser001")
)

$ErrorActionPreference = "Stop"

if (-not [string]::IsNullOrWhiteSpace($env:TAK_INSTALLER_USERS_JSON)) {
    $decodedUsers = $env:TAK_INSTALLER_USERS_JSON | ConvertFrom-Json
    $Users = [string[]]$decodedUsers
}

$secretMap = @{}
$secretFile = Join-Path $DeploymentRoot "secrets.env"
if (Test-Path -LiteralPath $secretFile -PathType Leaf) {
    Get-Content -LiteralPath $secretFile |
        Where-Object { $_ -match '^[A-Z0-9_]+=' } |
        ForEach-Object {
            $pair = $_ -split '=', 2
            $secretMap[$pair[0]] = $pair[1]
        }
}
if (-not [string]::IsNullOrWhiteSpace($env:TAK_CERT_PASSWORD)) {
    $secretMap["TAK_CERT_PASSWORD"] = $env:TAK_CERT_PASSWORD
}
Get-ChildItem Env:TAK_USER_CERT_PASSWORD_* | ForEach-Object {
    $secretMap[$_.Name] = $_.Value
}

$sharedCertificatePassword = $secretMap["TAK_CERT_PASSWORD"]
if ([string]::IsNullOrWhiteSpace($sharedCertificatePassword)) {
    throw "TAK_CERT_PASSWORD is missing from secrets.env"
}
$sharedCertificatePasswordXml = [System.Security.SecurityElement]::Escape($sharedCertificatePassword)

$certificatesDirectory = Join-Path $TakPackageRoot "tak\certs\files"
$artifactsDirectory = Join-Path $DeploymentRoot "artifacts"
New-Item -ItemType Directory -Force -Path $artifactsDirectory | Out-Null

$allCertificatesZip = Join-Path $artifactsDirectory "certs-files.zip"
Compress-Archive -Path (Join-Path $certificatesDirectory "*") -DestinationPath $allCertificatesZip -Force

foreach ($user in $Users) {
    $userPasswordKey = "TAK_USER_CERT_PASSWORD_" + ($user.ToUpperInvariant() -replace '[^A-Z0-9]', '_')
    $userCertificatePassword = $secretMap[$userPasswordKey]
    if ([string]::IsNullOrWhiteSpace($userCertificatePassword)) {
        $userCertificatePassword = $sharedCertificatePassword
    }

    $userP12 = Join-Path $certificatesDirectory "$user.p12"
    $truststoreP12 = Join-Path $certificatesDirectory "truststore-root.p12"
    if (-not (Test-Path -LiteralPath $userP12 -PathType Leaf)) {
        throw "Missing user identity: $userP12"
    }
    if (-not (Test-Path -LiteralPath $truststoreP12 -PathType Leaf)) {
        throw "Missing root truststore: $truststoreP12"
    }
    try {
        $certificate = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new(
            $userP12,
            $userCertificatePassword,
            [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet
        )
        $certificate.Dispose()
    }
    catch {
        throw "The selected certificate password does not unlock $user.p12"
    }
    $userCertificatePasswordXml = [System.Security.SecurityElement]::Escape($userCertificatePassword)

    $stagingDirectory = Join-Path $artifactsDirectory ("staging-" + [guid]::NewGuid().ToString("N"))
    $manifestDirectory = Join-Path $stagingDirectory "MANIFEST"
    New-Item -ItemType Directory -Force -Path $manifestDirectory | Out-Null

    $preferenceName = "$user.pref"
    $preference = @"
<?xml version='1.0' encoding='ASCII' standalone='yes'?>
<preferences>
  <preference version="1" name="cot_streams">
    <entry key="count" class="class java.lang.Integer">1</entry>
    <entry key="description0" class="class java.lang.String">$DeploymentName</entry>
    <entry key="enabled0" class="class java.lang.Boolean">true</entry>
    <entry key="connectString0" class="class java.lang.String">${ServerHost}:${ClientPort}:ssl</entry>
    <entry key="caLocation0" class="class java.lang.String">cert/truststore-root.p12</entry>
    <entry key="caPassword0" class="class java.lang.String">$sharedCertificatePasswordXml</entry>
    <entry key="clientPassword0" class="class java.lang.String">$userCertificatePasswordXml</entry>
    <entry key="certificateLocation0" class="class java.lang.String">cert/$user.p12</entry>
  </preference>
  <preference version="1" name="com.atakmap.app_preferences">
    <entry key="displayServerConnectionWidget" class="class java.lang.Boolean">true</entry>
  </preference>
</preferences>
"@
    Set-Content -LiteralPath (Join-Path $stagingDirectory $preferenceName) -Value $preference -Encoding ascii
    Copy-Item -LiteralPath $userP12 -Destination (Join-Path $stagingDirectory "$user.p12")
    Copy-Item -LiteralPath $truststoreP12 -Destination (Join-Path $stagingDirectory "truststore-root.p12")

    $uid = [guid]::NewGuid().ToString()
    $manifest = @"
<?xml version="1.0" encoding="UTF-8"?>
<MissionPackageManifest version="2">
  <Configuration>
    <Parameter name="uid" value="$uid"/>
    <Parameter name="name" value="$DeploymentName-$user"/>
    <Parameter name="onReceiveDelete" value="true"/>
  </Configuration>
  <Contents>
    <Content ignore="false" zipEntry="$preferenceName"/>
    <Content ignore="false" zipEntry="truststore-root.p12"/>
    <Content ignore="false" zipEntry="$user.p12"/>
  </Contents>
</MissionPackageManifest>
"@
    Set-Content -LiteralPath (Join-Path $manifestDirectory "manifest.xml") -Value $manifest -Encoding utf8

    $enrollmentZip = Join-Path $artifactsDirectory "$DeploymentName-$user-enrollment.zip"
    Compress-Archive -Path (Join-Path $stagingDirectory "*") -DestinationPath $enrollmentZip -Force
    Remove-Item -LiteralPath $stagingDirectory -Recurse -Force
}

Get-ChildItem -LiteralPath $artifactsDirectory -Filter "*.zip" |
    Select-Object Name, Length, LastWriteTime
