# Changelog

## 0.5.0-alpha.6

- Drop a ZIP or use the system file picker to inspect it automatically. Keep accepted ZIPs in the local data folder for recovery.

## 0.5.0-alpha.5

- Keep Windows startup messages visible and separate the wizard process from browser launch. Report conflicts with an already running launcher.

## 0.5.0-alpha.4

- Open the wizard in the default Windows browser when ready and reopen the running wizard on subsequent launches.

## 0.5.0-alpha.3

- Allow all stable 5.x minors from 5.6 onward. Keep 6.x and later available for inspection only pending compatibility review.

## 0.5.0-alpha.2

- Accept standard Docker releases from TAK 5.6 onward. Inspect the database image and matching storage path for releases outside 5.7.

## 0.5.0-alpha.1

- Install PostgreSQL 15 and PostGIS together on TAK 5.7 and verify extension loading before deployment.
- Report PostGIS binary mismatches during schema setup immediately.

## 0.5.0-alpha.0

- Added local ZIP inspection and conditional evaluation of newer standard 5.x Docker layouts.
- Preserved the 5.7 database workaround. Newer packages use their own database recipe and detected data path.
- Verified with synthetic archives only for newer versions. Real 5.8 and 5.9 testing remains pending.


## 0.4.1-alpha.0 - ARM64 installer testing

- Add an explicit `arm64` Debian build with a separately verified ARM64 Node.js runtime while retaining `amd64` builds.
- Record package target metadata and validate the runtime architecture at launch; reject unsupported `armhf` targets.
- Make package smoke checks architecture-aware, including validation of the actual ELF binary and a clearly labeled metadata-only mode for cross-built packages.
- Document Pi testing on 64-bit Ubuntu and verify ARM64 availability in the existing PostgreSQL image index and TAK Java base image.
- Preserve the laptop preview on `feature/ubuntu-deb`; the Pi deployment result is pending operator testing.

## 0.4.0-alpha.0 - Ubuntu distribution preview

- Add an Ubuntu amd64 `.deb` containing a verified Node.js runtime, locked production dependencies, an Applications launcher, and an explicit Docker access setup command.
- Declare Ubuntu dependencies so `apt install ./package.deb` resolves Docker Engine, Compose, Buildx, Python, OpenSSL, and ZIP-capable libarchive tools.
- Replace the Linux PowerShell path with native configuration and private enrollment helpers; retain the existing Windows scripts.
- Store packaged Linux deployments in a private XDG user data directory, repair TAK shell execute bits, and return container-generated certificate ownership to the invoking user.
- Offer allowlisted administrator identity and public CA downloads for manual Linux browser import.
- Add Linux integration tests, cross-platform browser workflow coverage, and a Debian artifact smoke check. Full clean-Ubuntu TAK deployment and browser login remain pending.

## 0.3.1-alpha.0 - Fresh-machine database build fix

- Replace the TAK 5.7 bundle's obsolete `postgres:15.1` build base with digest-pinned PostgreSQL 15.19 on Debian Bookworm, retaining PostGIS 3, Java 17, and TAK's PostgreSQL 15 data path. The old Bullseye PostgreSQL repository was archived and now makes fresh builds fail with apt exit 100.
- Preserve the first deployment failure and redact process output after reassembling complete lines, including secrets split across output chunks.
- Gate completion retry on the required certificate files and explain early failures without generating replacement CAs or overwriting identities.
- Add a failed-job diagnostic download and a read-only Windows diagnostic collector that excludes raw logs, configuration contents, passwords, and certificates.
- Record operator-confirmed system preparation, deployment, administrator web login, and WinTAK enrollment on a separate Windows test machine using the corrected package.

## 0.3.0-alpha.0 - Windows distribution preview

- Added a shareable Windows x64 ZIP containing the compiled application, production dependencies, and a verified portable Node.js runtime.
- Added a double-click launcher with integrity checks, WSL/Docker setup, restart instructions, and Docker Linux-engine readiness checks.
- Kept the wizard in the normal user's context and moved packaged deployment state to `%LOCALAPPDATA%\TAKInstaller`.
- Added packaging exclusion tests and a standalone distribution smoke test. Separate-machine validation was completed with the corrected `0.3.1-alpha.0` package.

## 0.2.0-alpha.0 - November 4, 2026

- Added the guided local Windows installer for standard TAK Server 5.7 Docker packages, including configurable resources, identities, users, passwords, and host ports.
- Added Docker build/startup orchestration, certificate generation, administrator promotion, completion recovery, and private enrollment downloads.
- Replaced hidden Windows file dialogs with in-page package browsing and added bounded startup/package checks with retry and control recovery.
- Fixed current-user administrator certificate installation using .NET certificate stores without changing PowerShell execution policy.
- Recorded operator-confirmed Docker deployment, administrator web login, and automatic WinTAK connection from the generated enrollment ZIP.
- Added regression coverage for Docker compatibility, installer requests, browsing, timeouts, and certificate validation.

This remains an alpha. TAK 5.6, ATAK end-to-end validation, federation, Azure, backup/restore, upgrades, rollback, and load testing remain follow-up work; see the roadmap and validation record.

## 0.1.0-alpha.0

- Initial versioned deployment specification, validation, sanitized planning, and Docker bundle generation.
