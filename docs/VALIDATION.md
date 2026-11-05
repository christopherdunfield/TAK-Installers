# Validation record

## ARM64 installer preview - 0.4.1-alpha.0 - November 5, 2026

The Ubuntu laptop checkpoint is saved at commit `6e6d507` on `feature/ubuntu-deb`; ARM work branches from it on `feature/arm64-testing`. The operator confirmed the immediate test target is 64-bit Ubuntu on the Pi. No Raspberry Pi OS or 32-bit target was enabled.

All 33 application tests and TypeScript checks passed. Added coverage pairs each Debian architecture with its correct Node runtime and rejects unsupported targets or inconsistent target metadata. The ARM64 Node.js 24.18.0 archive matched its pinned SHA-256 from the official release checksum list. The ARM Debian package passed structural checks for `Architecture: arm64`, the actual ELF AArch64 binary, target metadata, ownership, executable modes, license notices, and exclusions for private/generated artifacts.

The updated builder also produced an amd64 `0.4.1-alpha.0` package, which passed the full Ubuntu payload smoke check, including the actual launcher handoff, native configuration, and failure recovery against stub Docker commands. The original amd64 `0.4.0-alpha.0` package remains available separately for the deferred laptop test.

Using QEMU user emulation on the amd64 Ubuntu 26.04 build environment, the packaged ARM64 Node reported `linux`, `arm64`, and version `v24.18.0`. Its packaged launcher passed `--check-only` against stub Docker commands. The actual ARM Node then directly started the packaged wizard server, rendered the Linux UI, rejected unauthorized API requests, and completed authorized readiness requests. This did not test the full launcher's child-process handoff or a real Docker deployment on ARM.

Read-only Docker registry inspection confirmed that the existing pinned PostgreSQL digest is a multi-platform index containing an ARM64/v8 image and that `eclipse-temurin:17-jammy`, used by the supplied TAK package, has an ARM64/v8 variant. No container base references were changed and no forced x86 emulation was added. Native Pi installation, Docker dependency setup, full launcher handoff, TAK deployment, browser login, and client enrollment remain pending the operator test.

## Ubuntu distribution preview - 0.4.0-alpha.0

The Ubuntu amd64 package was built using `dpkg-deb` in an Ubuntu 26.04 WSL build environment. Windows-to-WSL build paths and temporary paths containing spaces were exercised. The Linux Node.js 24.18.0 archive was verified against its pinned official SHA-256 before staging. WSL is a build facility on this Windows workstation, not an Ubuntu recipient prerequisite.

All 32 JavaScript/TypeScript tests passed, including Windows certificate validation, browser certificate download authorization, Linux/Windows completion UI, Debian version conversion, and Linux readiness checks. TypeScript checks and compilation passed. Five native Python integration tests on Ubuntu passed using temporary synthetic certificates: CoreConfig namespace/settings preservation, fixed internal ports, executable repair, private permissions, per-user passwords, enrollment archive layout, rejection of missing connectors or incorrect passwords, and secret-safe CLI errors.

The extracted Debian payload passed its smoke check on Ubuntu 26.04: package metadata, root ownership and executable modes, runtime linkage, production license notices, private-artifact exclusions, bundled Node execution, launcher readiness, browser wizard startup, session-token enforcement, XDG data isolation, ZIP browsing/inspection, unsafe ZIP path rejection, real native configuration, and saved build-failure recovery. Docker commands were stubbed in this test; no TAK containers or existing deployments were changed. Apt's simulated installation resolved the declared dependencies without removals in this build environment. The launcher/setup shell syntax was checked without running privileged Docker setup.

This is not a pristine Ubuntu desktop installation or an end-to-end TAK deployment result. Real Docker image builds through this native package, Linux bind-mount certificate ownership, Docker group session refresh, browser CA/identity import and administrator login, client enrollment, and installation on Ubuntu 22.04/24.04 remain operator validation items. The supported target list is Ubuntu 22.04/24.04/26.04 LTS amd64; package/runtime smoke evidence currently covers 26.04 only. Existing Windows operator validation remains scoped to the earlier package.

## Fresh-machine build correction - 0.3.1-alpha.0

An external test reached the browser wizard after system preparation, then failed while building the database image. A later completion retry reported a missing `truststore-root.p12`; that was a secondary error because certificate generation had not started.

The original `postgres:15.1` base reproduced an `apt-get update` failure locally: `bullseye-pgdg` returned HTTP 404 with no Release file. PostgreSQL's [repository retirement notice](https://www.postgresql.org/message-id/apWm8-epjef2xpkM%40msg.df7cb.de) confirms that this repository was archived and removed from the active endpoint.

The corrected digest-pinned PostgreSQL 15.19 Bookworm recipe passed a no-cache build. In a disposable container with no network, no live volumes, and temporary database storage, PostgreSQL initialized at `/var/lib/postgresql/15/data`, Java 17 ran, and `postgis`, `postgis_topology`, and `fuzzystrmatch` extensions were created successfully.

All 26 tests, TypeScript checks, and compilation passed. The generated inline Compose build validated, and the rebuilt Windows ZIP passed its extraction, CMD launcher, bundled wizard, token enforcement, private-data isolation, and corrupt-payload rejection checks. Recovery tests preserve the initial redacted failure, reject completion before certificate generation, and leave mismatched deployments untouched.

After receiving `0.3.1-alpha.0`, the operator confirmed successful deployment on the separate test machine, followed by successful administrator web UI login and WinTAK enrollment. Together with the earlier reported system preparation and wizard launch, this completes the operator-reported separate-machine workflow for this package. The exact machine configuration and whether a prerequisite restart was required were not recorded. No existing live deployment was upgraded or modified during local build validation.

## Windows / TAK 5.7 checkpoint - November 4, 2026

This checkpoint covers the standard TAK Server `5.7-RELEASE-32` Docker package on Windows with Docker Desktop's Linux engine. It records one successful operator workflow, not a production-readiness certification or proof that every optional service works.

### Operator-confirmed results

- The guided Docker deployment completed successfully.
- Retrying administrator certificate installation after the import-script fix succeeded, and the operator logged into the TAK web UI.
- Importing the generated WinTAK enrollment ZIP established an automatic client connection.

These are operator-reported results from the live installation. Automated tests do not deploy TAK or connect WinTAK.

### Fixes included

- Replaced separate PowerShell file dialogs with an authenticated in-page folder and ZIP browser. Hidden dialogs had accumulated and occupied browser connections, preventing package inspection requests from starting.
- Added startup timeouts and retry, bounded archive inspection and hashing, visible inspection status, and control recovery after errors. Navigation no longer waits for recovery discovery after Docker readiness succeeds.
- Accept quoted ZIP paths and invalidate an inspection when the operator edits the path.
- Replaced Security/PKI PowerShell cmdlets in administrator certificate installation with .NET certificate-store APIs. Verify private-key availability and CA trust after import, and allow retry without redeployment or installer restart.

### Automated verification

Run from the repository directory on Windows with Node.js 22 or later:

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run build
git diff --check
```

At this checkpoint, TypeScript checking, compilation, and all 18 tests across six test files passed on Windows. Tests cover deployment specifications, Docker bundle generation, request sanitization, startup and inspection timeout recovery, local file browsing, unsupported-package handling, and certificate validation without the Security/PKI modules. Certificate tests reject wrong passwords, missing private keys, and non-CA trust inputs without changing Windows trust. The Windows certificate test is skipped on other platforms.

The live package-browse and inspection API calls also completed successfully. TAK 5.6 was detected and blocked as unsupported; it was not deployed by this workflow.

### Remaining validation

- ATAK enrollment ZIP import and connection.
- Federation connection, trust, and policy behavior.
- Automated authenticated endpoint checks beyond listeners and startup logs.
- Backup/restore, upgrade, rollback, representative load, and long-duration operation.
- Additional TAK release profiles and Linux operator workflows.

Distribution packages, deployment records, logs, passwords, certificate material, and generated enrollment ZIPs remain private ignored runtime data and are not part of this checkpoint's source commit.
