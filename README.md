# TAK Installer

TAK Installer is a Docker-first guided installer for repeatable TAK Server installations. An operator can select a TAK package, ports, resource limits, deployment identity, users, administrators, and certificate passwords from a local browser wizard.

## Release compatibility

The inspector identifies hardened Docker packages by their Dockerfiles. Hardened deployment is pending verification of database initialization, certificate sharing and startup. Use a standard Docker ZIP for deployment.

Version `0.5.0-alpha.6` accepts standard TAK Server Docker releases in the 5.x series starting at 5.6, including 5.10, 5.12 and later minors. Major versions starting with 6.x can be inspected but require compatibility review before deployment. Drag each official ZIP onto **Inspect TAK ZIP.cmd** in the extracted Windows build, or run `npm run cli -- inspect "/path/to/package.zip"`. Inspection does not launch Docker. Check the reported digest against the distributor’s checksum when available.

Packages outside 5.7 must include the server and database Dockerfiles, certificate scripts, UserManager, network connectors and a recognizable versioned PostgreSQL data directory in configureInDocker.sh matching the postgres image. The installer uses the package database Dockerfile for these releases. For these packages, CLI plan and generate commands need the actual ZIP and exact version. Unknown layouts and releases below 5.6 are blocked. Use separate test directories and ports for each version. Never attach an existing database volume to a different release.

No real 5.8 or 5.9 deployment has been verified. Check database persistence after a restart, authenticated administrator access, enrollment and a live CoT message before relying on a new release.

## Previous milestone

Version `0.4.1-alpha.0` adds an ARM64 Ubuntu package for Pi installer testing, alongside the amd64 laptop build. The laptop checkpoint is saved on `feature/ubuntu-deb`; current ARM work is on `feature/arm64-testing`. Clean-machine Linux deployment results remain pending. The Windows `0.3.1-alpha.0` package has an operator-confirmed separate-machine workflow through system preparation, TAK deployment, administrator web login, and WinTAK ZIP enrollment. See the [changelog](CHANGELOG.md), [ARM64 test guide](docs/ARM64_TESTING.md), and [validation record](docs/VALIDATION.md).

The current Windows milestone provides:

- a local, non-technical browser wizard;
- inspection of an operator-supplied standard TAK Server Docker package;
- drag-and-drop ZIP selection and a native file picker with automatic inspection,
- configurable deployment names, server identity, CA name, resources, and host ports;
- separate CA/truststore, administrator, and standard-user password policies, with one password per group or unique PKCS#12 passwords per identity;
- live Docker build, database initialization, TAK startup, certificate generation, and readiness progress;
- administrator promotion and validated per-user ATAK/WinTAK enrollment ZIPs;
- private download links for the complete `certs/files` archive and each user's enrollment ZIP;
- one-click installation of an administrator identity and deployment CA into the current Windows user's certificate stores for Chrome;
- a versioned specification and CLI/Compose generator for advanced workflows.

This alpha does **not** download TAK software. The operator supplies a legitimately obtained TAK Docker release bundle. Use the compatibility checks above before deployment. TAK packages, certificates, keys, passwords, and generated bundles are excluded from Git.

On November 4, 2026, the operator confirmed a successful TAK 5.7 Docker deployment, administrator certificate installation and web UI login, and automatic WinTAK connection after importing the generated enrollment ZIP. See [Validation record](docs/VALIDATION.md) for the tested scope and remaining checks.

## Quick start

For recipients, use the Windows x64 ZIP: extract it and double-click **Start TAK Installer.cmd**. The package includes Node.js and application dependencies, handles missing WSL/Docker prerequisites, and opens the wizard when Docker is ready. See [Windows distribution](docs/WINDOWS_PACKAGE.md) for build instructions, private-data location, and validation limits.

For Ubuntu 22.04, 24.04, or 26.04 LTS on amd64, install the `.deb` with `sudo apt install ./tak-installer_0.4.1~alpha.0-1_amd64.deb`. On a new Docker installation, run `tak-installer-setup`, log out and back in, then choose **TAK Installer** in Applications or run `tak-installer`. See [Ubuntu distribution](docs/UBUNTU_PACKAGE.md). Ubuntu uses native Docker Engine; its package does not require WSL, npm, or PowerShell.

For the current ARM64 Pi test build on 64-bit Ubuntu, use `tak-installer_0.4.1~alpha.0-1_arm64.deb` and follow the [ARM64 test guide](docs/ARM64_TESTING.md). Raspberry Pi OS and 32-bit installations are not enabled in this package.

For development from source on Windows:

1. Start Docker Desktop and wait until it reports that the engine is running.
2. Open PowerShell in this repository.
3. The first time only, run `npm install`.
4. Run `npm run installer`.
5. Keep the PowerShell window open while the local wizard is running. The installer opens in the default browser and walks through package selection, names, resources, ports, users, review, deployment, and downloads.

The wizard binds only to the local computer, creates a random session token, refuses to overwrite an existing deployment folder, and checks every selected host port before deployment. The final operator certificate archive contains private keys and must be stored as sensitive material. Certificate passwords are shown only in the live completion session and are not written into the sanitized installation record.

If PowerShell blocks `npm.ps1`, use `npm.cmd install` and `npm.cmd run installer`. Open the displayed local address in Chrome or Edge if an editor's embedded browser stalls. Drop one official Docker ZIP or click **Choose ZIP**. The browser streams it to the installer on this computer. Allow space for one local copy per distinct accepted ZIP (up to 8 GiB each). Windows stores these in `%LOCALAPPDATA%\TAKInstaller\package-cache` for deployment recovery. Keep the copy while recovery is needed.

System checks offer a retry button when they fail. Package inspection shows activity and returns an error after its time limit rather than leaving its controls disabled. Changing the package path requires a new inspection.

After deployment, install the administrator certificate from the completion page, then close all Chrome windows and reopen Chrome before accessing the web UI. If certificate installation fails, retry it on that same page; the script is read fresh on each attempt. Keep the completion page and installer process open until downloads and certificate installation are finished, because certificate passwords are held only in the live session.

Advanced plan-only workflow:

```powershell
npm run cli -- plan examples/docker-basic.json
npm run cli -- generate examples/docker-basic.json --output output/docker-basic
```

Generated and applied runtime material is kept under the ignored `runtime/` directory. Do not commit that directory or distribute the full certificate archive to ordinary users.

## Product phases

1. Docker plan and bundle generation — implemented.
2. Docker apply, readiness checks, certificate generation, admin promotion, and enrollment packaging for standard TAK 5.7 — implemented.
3. Guided local Windows browser wizard — implemented in alpha.
4. Ubuntu `.deb` and native Linux wizard workflow — automated checks complete; clean-machine operator validation pending.
5. Azure deployment adapter.
6. Federation Hub package and workload adapter.

See [Product specification](docs/PRODUCT_SPEC.md), [Architecture](docs/ARCHITECTURE.md), and [Roadmap](docs/ROADMAP.md).
