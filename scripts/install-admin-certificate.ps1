param(
    [Parameter(Mandatory = $true)]
    [string]$CertificatePath,

    [Parameter(Mandatory = $true)]
    [string]$CaPath,

    [switch]$ValidateOnly
)

$ErrorActionPreference = "Stop"

$plainPassword = $env:TAK_INSTALLER_PFX_PASSWORD
if ([string]::IsNullOrWhiteSpace($plainPassword)) {
    throw "The administrator certificate password was not supplied"
}
if (-not [System.IO.File]::Exists($CertificatePath)) {
    throw "The administrator certificate file is missing"
}
if (-not [System.IO.File]::Exists($CaPath)) {
    throw "The TAK certificate authority file is missing"
}

# Use .NET directly: the Security and PKI PowerShell modules may not load
# in the process that hosts the local installer. Never change execution policy.
$identity = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new(
    $CertificatePath,
    $plainPassword,
    [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet
)
$ca = $null
try {
    if (-not $identity.HasPrivateKey) {
        throw "The selected administrator identity does not contain a private key"
    }
    $identityThumbprint = $identity.Thumbprint
    $ca = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($CaPath)
    $constraints = $ca.Extensions | Where-Object { $_.Oid.Value -eq "2.5.29.19" }
    if ($null -eq $constraints -or -not $constraints.CertificateAuthority) {
        throw "The selected CA file is not a certificate authority"
    }
    $caThumbprint = $ca.Thumbprint
    if ($ValidateOnly) {
        [pscustomobject]@{
            IdentityValidated = $true
            IdentityThumbprint = $identityThumbprint
            CaValidated = $true
            CaThumbprint = $caThumbprint
        } | ConvertTo-Json -Compress
        return
    }

    $identityStore = [System.Security.Cryptography.X509Certificates.X509Store]::new("My", "CurrentUser")
    $caStore = [System.Security.Cryptography.X509Certificates.X509Store]::new("Root", "CurrentUser")
    try {
        $identityStore.Open([System.Security.Cryptography.X509Certificates.OpenFlags]::ReadWrite)
        $existingIdentities = $identityStore.Certificates.Find("FindByThumbprint", $identityThumbprint, $false)
        $hasPrivateKey = $false
        foreach ($existing in $existingIdentities) {
            if ($existing.HasPrivateKey) { $hasPrivateKey = $true }
            $existing.Dispose()
        }
        if (-not $hasPrivateKey) {
            # Persist the identity in this Windows user's key store. Do not make
            # its private key exportable or place it in a machine-wide store.
            $flags = [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::UserKeySet -bor
                [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::PersistKeySet
            $persistentIdentity = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new(
                $CertificatePath, $plainPassword, $flags
            )
            try { $identityStore.Add($persistentIdentity) }
            finally { $persistentIdentity.Dispose() }
        }

        $caStore.Open([System.Security.Cryptography.X509Certificates.OpenFlags]::ReadWrite)
        $existingCas = $caStore.Certificates.Find("FindByThumbprint", $caThumbprint, $false)
        if ($existingCas.Count -eq 0) { $caStore.Add($ca) }
        foreach ($existing in $existingCas) { $existing.Dispose() }

        $installedIdentities = $identityStore.Certificates.Find("FindByThumbprint", $identityThumbprint, $false)
        $identityInstalled = $false
        foreach ($installed in $installedIdentities) {
            if ($installed.HasPrivateKey) { $identityInstalled = $true }
            $installed.Dispose()
        }
        $installedCas = $caStore.Certificates.Find("FindByThumbprint", $caThumbprint, $false)
        $caTrusted = $installedCas.Count -gt 0
        foreach ($installed in $installedCas) { $installed.Dispose() }
        if (-not $identityInstalled -or -not $caTrusted) {
            throw "Windows did not retain the administrator private key or CA trust. Retry certificate installation."
        }

        [pscustomobject]@{
            IdentityInstalled = $identityInstalled
            IdentityThumbprint = $identityThumbprint
            CaTrusted = $caTrusted
            CaThumbprint = $caThumbprint
        } | ConvertTo-Json -Compress
    }
    finally {
        $identityStore.Dispose()
        $caStore.Dispose()
    }
}
finally {
    $identity.Dispose()
    if ($null -ne $ca) { $ca.Dispose() }
    $plainPassword = $null
}
