# Windows distribution

## Recipient workflow

Extract the clean Windows x64 release ZIP into a permanent local folder and double-click `Start TAK Installer.cmd` as the normal desktop user. No separate Node.js, npm, Git, or TypeScript installation is needed.

The launcher verifies the extracted payload, checks the Docker Linux engine, and installs missing WSL/Docker prerequisites. Only the WSL helper requests Windows elevation; the TAK wizard and administrator certificate installation stay in the original user context. When a Windows restart is required, setup stops with instructions to restart and run the same launcher again. It does not force a reboot, change firmware settings, switch existing container backends, or accept Docker's agreement for the recipient.

Docker Desktop is downloaded from its official endpoint when missing, and its Authenticode status and Docker publisher are checked before execution. The official installer and first-run screens handle the recipient's approval and agreement. Docker licensing and organizational approval remain the recipient's responsibility.

Internet is required for missing prerequisites and image builds. The recipient supplies a legitimately obtained standard TAK Server Docker package (5.x starting at 5.6, subject to layout checks. TAK 6.x and later are inspection only). TAK software is never redistributed in the tool ZIP.

## Contents and private data

The clean ZIP includes a checksum-pinned official Node.js Windows runtime and its license, compiled application code, locked production dependencies with their licenses, three deployment helper scripts, the launcher, and operator instructions. It excludes Git history, application tests, development dependencies, TAK packages, deployment state, logs, secrets, and generated certificates or enrollment ZIPs. The builder uses explicit source paths rather than copying the repository.

Private deployments are stored under `%LOCALAPPDATA%\TAKInstaller\installer-deployments`, outside the extracted program. Keep that directory private; removing the program ZIP does not uninstall WSL/Docker or remove deployments. Always distribute the original clean ZIP, never a used working folder. Preserve private data if upgrading to a newer tool package.

The manifest checks accidental corruption. The release ZIP and its `.sha256` must be obtained from a trusted distributor; an unsigned manifest alone does not establish publisher identity. The CMD launcher scopes execution policy to its PowerShell child process. It does not modify persistent execution-policy settings or override enterprise-enforced policies. An organization may require code signing and application approval before deployment.

## Build and verification

From the repository on Windows x64:

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run package:windows
node tools/smoke-windows-package.mjs output/releases/TAK-Installer-0.3.1-alpha.0-windows-x64.zip
```

The ZIP and SHA-256 sidecar are written to ignored `output/releases/`. The official Node.js archive is cached under ignored `output/package-cache/` and checked against the pinned SHA-256 before use. Update the pinned runtime version and digest together when maintaining the package.

For a recipient-side diagnostic that does not install prerequisites or launch the wizard:

```text
Start TAK Installer.cmd -CheckOnly
```

The smoke test extracts to a temporary folder containing spaces, checks payload hashes and exclusions, executes the CMD launcher in check-only mode, starts the wizard with the bundled runtime, verifies loopback access, token enforcement, and isolated private-data recovery, and checks that a corrupted payload is rejected. It stops only that test server and removes its temporary files. It does not install dependencies, create TAK containers, or touch real certificate stores.

The automated smoke test runs on a prepared workstation. Operator testing on a separate machine supplements it; support across Windows builds, enterprise restrictions, and mandatory restart/resume scenarios still requires additional coverage.

An external tester reported successful system preparation and wizard startup, followed by a database-image build failure. The original PostgreSQL 15.1 base reproduced an apt repository 404 locally; `0.3.1-alpha.0` replaces that obsolete base and improves failure reporting. On November 4, 2026, the operator confirmed that the corrected package successfully deployed on the separate machine and that administrator web login and WinTAK ZIP enrollment also succeeded. These are operator-reported results; no remote-machine logs or exact hardware/Windows configuration were collected.

On November 4, 2026, all 21 automated tests passed on Windows, and the `0.3.0-alpha.0` ZIP passed the full extraction/CMD-launcher/wizard smoke test on the prepared workstation. Private-data recovery used an isolated temporary record, and modifying a packaged file caused the launcher to reject the corrupted payload. No prerequisites were installed during these tests.

## Diagnosing a failed deployment

Keep the first error before using recovery. Version `0.3.1-alpha.0` saves first/last failure records privately and offers **Download diagnostics** on failed jobs. Completion retry is offered only when the required certificates were confirmed; it cannot recover an image build that never reached certificate generation.

Double-click **Collect diagnostics.cmd** for a read-only system/container summary. It writes a JSON report under `%LOCALAPPDATA%\TAKInstaller\diagnostics`. The collector exports selected Docker state and file-presence flags; it does not export raw logs, environment variables, CoreConfig contents, certificate contents, private keys, passwords, or enrollment packages. It can be copied with `collect-diagnostics.cjs` into an older extracted package beside its launcher to inspect that machine without redeployment.

Official guidance:

- [Docker Desktop Windows installation](https://docs.docker.com/desktop/setup/install/windows-install/)
- [WSL installation and update commands](https://learn.microsoft.com/windows/wsl/basic-commands)
- [Pinned Node.js release checksums](https://nodejs.org/dist/v24.18.0/SHASUMS256.txt)
