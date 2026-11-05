# Ubuntu package

The `amd64` and `arm64` Debian packages target Ubuntu 22.04, 24.04, and 26.04 LTS. They run TAK Server 5.7 in native Docker Engine containers. Ubuntu does not require WSL or Docker Desktop. These Linux packages are alpha builds; clean-machine deployment, browser administrator login, and client enrollment still require operator validation. The original laptop checkpoint is `0.4.0-alpha.0`; see [ARM64_TESTING.md](ARM64_TESTING.md) for the current `0.4.1-alpha.0` Pi test package.

## Install and launch

Copy the `.deb` to the Ubuntu computer. From its directory, install with:

```sh
sudo apt update
sudo apt install ./tak-installer_0.4.1~alpha.0-1_amd64.deb
```

Use `apt install ./…` so Ubuntu installs missing dependencies. Internet access and enabled Ubuntu `universe` repositories are required. `dpkg -i` alone does not fetch dependencies. The package bundles a SHA-256-verified Node.js runtime and locked application dependencies; recipients do not need npm, Git, a build toolchain, or PowerShell.

The declared dependencies include Python 3, OpenSSL, libarchive tools, Docker Engine, Compose 2.17+, and Buildx. Existing official Docker CE/Compose plugin packages can satisfy the alternatives. The package does not add Docker repositories or automatically replace conflicting container runtimes. If apt proposes removing an existing runtime, stop and review the existing Docker installation. Docker installation and container image builds require online repositories.

For a new native Docker installation, run once as your normal user:

```sh
tak-installer-setup
```

This uses sudo to start Docker when needed and add the invoking user to the `docker` group. That membership grants administrator-equivalent access. Log out of Ubuntu and log back in to apply the group membership. Existing users with working Docker access can skip setup. The wizard itself refuses to run as root.

Then choose **TAK Installer** in Applications, or run:

```sh
tak-installer
```

The launcher checks dependencies and Docker access, opens the local browser wizard, and stays in a terminal while the wizard runs. Supply your legitimately obtained standard TAK Server 5.7 Docker ZIP. Keep the terminal and completion page open while downloading private artifacts and copying certificate passwords.

`tak-installer --check-only` checks readiness without starting the wizard. `tak-installer --no-browser` prints the loopback address for manual browser access. For a remote Ubuntu server, forward that loopback port over SSH and open it on the administrator workstation; package browsing refers to paths on the Ubuntu host.

## Administrator browser certificate

On Linux, the completion page downloads the deployment CA and the selected administrator's PKCS#12 identity separately. Import the CA under your browser's certificate authorities and the identity under personal/your certificates, using the displayed identity password. Review the CA before enabling website trust. Browser certificate menus vary; restart the browser after import. The package does not modify system trust or silently import identities into browser profiles.

Enrollment ZIPs retain the same ATAK/WinTAK format as the Windows installer, including the selected host port and each user's password. The complete certificate ZIP contains CA private keys and belongs only with the deployment administrator.

## Private state and removal

Deployment state is stored at `${XDG_DATA_HOME:-$HOME/.local/share}/tak-installer/installer-deployments`, under a private user directory. The packaged application lives in `/usr/lib/tak-installer`. Package updates and `sudo apt remove tak-installer` preserve user deployment data, Docker containers, networks, volumes, and installed Docker dependencies. Removal does not stop deployed TAK services. Manage those deployments separately after reviewing their generated Compose bundle and backups.

## Build

From a development checkout with `npm ci` already complete:

```sh
npm run package:deb
npm run package:deb:arm64
```

Build on Linux with `python3`, `dpkg-deb`, and `tar`, or on Windows with an Ubuntu WSL distribution (`TAK_BUILD_WSL_DISTRO` selects a different distribution). WSL is only the Windows build environment; it is not a recipient dependency. The builder allowlists compiled application code, locked production dependencies, native Linux helpers, the launcher, and license notices. It excludes TAK software, generated deployments, certificates, enrollment packages, and development tooling.

The artifact and SHA-256 sidecar are written under ignored `output/releases/`. The builder defaults to amd64 on x64 build hosts and arm64 on ARM64 build hosts; `node tools/package-deb.mjs --arch amd64` or `--arch arm64` selects a target explicitly after compilation. The bundled official Node.js 24.18.0 Linux runtime is selected for that target and checked against its pinned SHA-256 from [Node's release checksums](https://nodejs.org/dist/v24.18.0/SHASUMS256.txt). Package creation uses [`dpkg-deb --root-owner-group`](https://manpages.ubuntu.com/manpages/noble/man1/dpkg-deb.1.html) on a native Linux staging filesystem for correct ownership and executable modes.

Run native checks on Ubuntu with:

```sh
python3 tests/linux-runtime.test.py
python3 tools/smoke-deb.py output/releases/tak-installer_0.4.1~alpha.0-1_amd64.deb
```

The smoke test extracts the package into temporary storage and uses stub Docker commands. It checks the actual launcher, wizard, configuration, and failure recovery without installing the package or starting TAK containers.

Validation details are recorded in [VALIDATION.md](VALIDATION.md). Docker's [Ubuntu installation documentation](https://docs.docker.com/engine/install/ubuntu/) covers existing-engine conflicts and the official Docker CE alternative.
