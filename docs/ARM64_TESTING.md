# ARM64 installer test

Branch: `feature/arm64-testing`. Version: `0.4.1-alpha.0`.

This package targets **64-bit Ubuntu 22.04, 24.04, or 26.04 LTS on ARM64**. It is separate from the saved laptop checkpoint on `feature/ubuntu-deb`. Raspberry Pi OS and 32-bit `armhf` are not enabled in this build. This test validates the installer workflow on ARM; it does not revisit whether TAK can run on your existing Pi hardware.

## Before installing

Check the operating system and architecture:

```sh
cat /etc/os-release
dpkg --print-architecture
```

The distribution must be Ubuntu and the architecture must say `arm64`.

## Install

Copy the ARM64 `.deb` and `.sha256` files to the Pi. From that directory:

```sh
sha256sum -c tak-installer_0.4.1~alpha.0-1_arm64.deb.sha256
sudo apt update
sudo apt install ./tak-installer_0.4.1~alpha.0-1_arm64.deb
```

If Docker already works for your normal user, continue to launch. Otherwise run:

```sh
tak-installer-setup
```

That command uses sudo to start native Docker if needed and grant the invoking user Docker-group access. Log out and log back in before continuing. It does not run the wizard as root. Internet access is needed for dependencies and Docker image builds.

## Launch and validate

```sh
tak-installer --check-only
tak-installer
```

You can also choose **TAK Installer** from Applications on Ubuntu Desktop. Supply your standard TAK Server 5.7 Docker ZIP, select resource allocations appropriate for this machine, and use a new deployment name and unused host ports. Existing deployments are not upgraded by this workflow.

For an Ubuntu server without a desktop, run `tak-installer --no-browser`. Forward its printed loopback port from your workstation using SSH, for example `ssh -L 17890:127.0.0.1:17890 <user>@<pi-address>`, and open `http://127.0.0.1:17890`. Match the actual printed port if it differs. The selected package path is on the Pi. Keep the terminal/session running throughout deployment.

Confirm package browsing/inspection, image builds, database initialization, certificate generation, administrator promotion, and enrollment downloads. For browser access, download only the public deployment CA and your administrator PKCS#12 identity from the completion page, import them through your browser's certificate settings with the shown password, and test administrator login. Import a per-user enrollment ZIP on a TAK client and verify connection to the Pi's reachable hostname/IP and selected port.

If the wizard reports a deployment failure, keep the session open and choose **Download diagnostics**. Capture the first error before restarting or retrying. The diagnostic report excludes passwords and certificate contents. Do not share the full certificate ZIP or private deployment directory as diagnostics.

## Build and local checks

```sh
npm run package:deb:arm64
python3 tools/smoke-deb.py output/releases/tak-installer_0.4.1~alpha.0-1_arm64.deb --metadata-only
```

The builder chooses the pinned ARM64 Node.js archive and emits `Architecture: arm64`. Target metadata records the expected Node architecture, and the launcher rejects a mismatch. The PostgreSQL pinned image is a multi-platform index containing `linux/arm64/v8`; the supplied TAK Java base `eclipse-temurin:17-jammy` also has an ARM64 variant. Docker chooses the native platform without forcing x86 emulation.

On the ARM machine, omit `--metadata-only` for the full package smoke test. That smoke uses stub Docker commands and temporary data; the actual TAK deployment and client/browser checks above provide the hardware validation. See [VALIDATION.md](VALIDATION.md) for the current evidence and limits.

On an amd64 Ubuntu build workstation with `qemu-user`, `libc6-arm64-cross`, and `libstdc++6-arm64-cross` installed, `python3 tools/smoke-arm-runtime.py <arm64.deb>` runs the bundled ARM Node under QEMU. It checks the actual runtime, launcher's check-only path, direct wizard server startup, and API session authorization. It does not exercise the full launcher child-process handoff, real Docker, or Pi hardware.
