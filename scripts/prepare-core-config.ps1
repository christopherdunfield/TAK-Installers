param(
    [Parameter(Mandatory = $true)]
    [string]$TakRoot,

    [int]$ClientTlsPort = 8089,
    [int]$WebTakPort = 8443,
    [int]$FederationHttpsPort = 8444,
    [int]$CertificateEnrollmentPort = 8446,
    [int]$AdminWebPort = 8451
)

$ErrorActionPreference = "Stop"

$databasePassword = $env:TAK_INSTALLER_DATABASE_PASSWORD
$certificatePassword = $env:TAK_INSTALLER_CERTIFICATE_PASSWORD
if ([string]::IsNullOrWhiteSpace($databasePassword)) {
    throw "The database password was not supplied"
}
if ([string]::IsNullOrWhiteSpace($certificatePassword)) {
    throw "The certificate password was not supplied"
}

$examplePath = Join-Path $TakRoot "CoreConfig.example.xml"
$activePath = Join-Path $TakRoot "CoreConfig.xml"
if (-not (Test-Path -LiteralPath $examplePath -PathType Leaf)) {
    throw "CoreConfig.example.xml is missing"
}

[xml]$config = Get-Content -LiteralPath $examplePath
$connection = $config.SelectSingleNode("//*[local-name()='repository']/*[local-name()='connection']")
if ($null -eq $connection) {
    throw "The database connection element is missing from CoreConfig.example.xml"
}
$connection.SetAttribute("password", $databasePassword)

$securityTls = $config.SelectSingleNode("//*[local-name()='security']/*[local-name()='tls']")
if ($null -eq $securityTls) {
    throw "The security TLS element is missing from CoreConfig.example.xml"
}
$securityTls.SetAttribute("keystoreFile", "/opt/tak/certs/files/takserver.jks")
$securityTls.SetAttribute("truststoreFile", "/opt/tak/certs/files/truststore-root.jks")
$securityTls.SetAttribute("keystorePass", $certificatePassword)
$securityTls.SetAttribute("truststorePass", $certificatePassword)

$network = $config.SelectSingleNode("//*[local-name()='network']")
if ($null -eq $network) {
    throw "The network element is missing from CoreConfig.example.xml"
}

$client = $network.SelectSingleNode("*[local-name()='input' and @_name='stdssl']")
$webtak = $network.SelectSingleNode("*[local-name()='connector' and @_name='https']")
$federationHttps = $network.SelectSingleNode("*[local-name()='connector' and @_name='fed_https']")
$certificateEnrollment = $network.SelectSingleNode("*[local-name()='connector' and @_name='cert_https']")
if ($null -eq $client -or $null -eq $webtak -or $null -eq $federationHttps -or $null -eq $certificateEnrollment) {
    throw "One or more required TAK 5.7 network connectors are missing"
}
$client.SetAttribute("port", [string]$ClientTlsPort)
$webtak.SetAttribute("port", [string]$WebTakPort)
$federationHttps.SetAttribute("port", [string]$FederationHttpsPort)
$certificateEnrollment.SetAttribute("port", [string]$CertificateEnrollmentPort)

$admin = $network.SelectSingleNode("*[local-name()='connector' and @_name='admin_https']")
if ($null -eq $admin) {
    $admin = $config.CreateElement("connector", $config.DocumentElement.NamespaceURI)
    [void]$network.AppendChild($admin)
}
$admin.SetAttribute("port", [string]$AdminWebPort)
$admin.SetAttribute("clientAuth", "true")
$admin.SetAttribute("_name", "admin_https")

$settings = New-Object System.Xml.XmlWriterSettings
$settings.Indent = $true
$settings.Encoding = New-Object System.Text.UTF8Encoding($false)
$writer = [System.Xml.XmlWriter]::Create($activePath, $settings)
try {
    $config.Save($writer)
}
finally {
    $writer.Dispose()
}

Write-Output "Prepared TAK 5.7 CoreConfig.xml"
