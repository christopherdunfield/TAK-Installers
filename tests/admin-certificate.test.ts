import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";

const execFileAsync = promisify(execFile);

it.skipIf(process.platform !== "win32")("validates identities without Security/PKI modules or changing trust", async () => {
  const directory = await mkdtemp(join(tmpdir(), "tak-certificate-test-"));
  try {
    const harness = join(directory, "validate.ps1");
    await writeFile(harness, `
$ErrorActionPreference = 'Stop'
Import-Module Microsoft.PowerShell.Utility
$PSModuleAutoLoadingPreference = 'None'
$env:TAK_INSTALLER_PFX_PASSWORD = 'synthetic-test-password'
$key = [System.Security.Cryptography.RSACng]::new(2048)
$caKey = [System.Security.Cryptography.RSACng]::new(2048)
$request = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=TAK TEST ADMIN', $key, [System.Security.Cryptography.HashAlgorithmName]::SHA256, [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
$caRequest = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=TAK TEST CA', $caKey, [System.Security.Cryptography.HashAlgorithmName]::SHA256, [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
$caRequest.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($true, $false, 0, $true))
$start = [DateTimeOffset]::UtcNow.AddMinutes(-1)
$identity = $request.CreateSelfSigned($start, $start.AddDays(1))
$ca = $caRequest.CreateSelfSigned($start, $start.AddDays(1))
try {
  $pfxPath = [System.IO.Path]::Combine($env:TEST_DIRECTORY, 'identity.p12')
  $caPath = [System.IO.Path]::Combine($env:TEST_DIRECTORY, 'ca.cer')
  $publicPath = [System.IO.Path]::Combine($env:TEST_DIRECTORY, 'identity.cer')
  [System.IO.File]::WriteAllBytes($pfxPath, $identity.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Pkcs12, $env:TAK_INSTALLER_PFX_PASSWORD))
  [System.IO.File]::WriteAllBytes($caPath, $ca.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert))
  [System.IO.File]::WriteAllBytes($publicPath, $identity.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert))
  & $env:TEST_SCRIPT -CertificatePath $pfxPath -CaPath $caPath -ValidateOnly
  $env:TAK_INSTALLER_PFX_PASSWORD = 'wrong-test-password'
  $rejected = $false
  try { & $env:TEST_SCRIPT -CertificatePath $pfxPath -CaPath $caPath -ValidateOnly } catch { $rejected = $true }
  if (-not $rejected) { throw 'An incorrect password was accepted' }
  $env:TAK_INSTALLER_PFX_PASSWORD = 'synthetic-test-password'
  $rejected = $false
  try { & $env:TEST_SCRIPT -CertificatePath $publicPath -CaPath $caPath -ValidateOnly } catch { $rejected = $_.Exception.Message -match 'private key' }
  if (-not $rejected) { throw 'An identity without a private key was accepted' }
  $rejected = $false
  try { & $env:TEST_SCRIPT -CertificatePath $pfxPath -CaPath $publicPath -ValidateOnly } catch { $rejected = $_.Exception.Message -match 'certificate authority' }
  if (-not $rejected) { throw 'A leaf certificate was accepted as a CA' }
  if (Get-Module Microsoft.PowerShell.Security,PKI) { throw 'Security or PKI module unexpectedly loaded' }
} finally { $identity.Dispose(); $ca.Dispose(); $key.Dispose(); $caKey.Dispose() }
`);
    const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-File", harness], {
      env: { ...process.env, TEST_DIRECTORY: directory, TEST_SCRIPT: resolve("scripts/install-admin-certificate.ps1") },
      timeout: 30_000, windowsHide: true,
    });
    const result = JSON.parse(stdout.trim());
    expect(result).toMatchObject({ IdentityValidated: true, CaValidated: true });
    expect(result.IdentityThumbprint).toMatch(/^[A-F0-9]{40}$/);
    expect(result.CaThumbprint).toMatch(/^[A-F0-9]{40}$/);
    expect(stdout).not.toContain("synthetic-test-password");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 40_000);
