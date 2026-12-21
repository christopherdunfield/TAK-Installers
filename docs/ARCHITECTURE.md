# Architecture

## Core principle

The installer is a configuration compiler with platform adapters. The guided UI, command line, and future unattended mode all produce the same versioned deployment specification.

```text
Guided wizard / CLI
        |
        v
Versioned deployment specification
        |
        +----------------------+----------------------+
        |                      |                      |
        v                      v                      v
Package inspector       Platform adapter      Artifact pipeline
TAK version/family      Docker / Azure         certs/files + users
        |                      |                      |
        +----------------------+----------------------+
                               |
                               v
                    Plan -> Apply -> Validate
                               |
                               v
                  Sanitized result + private outputs
```

## Boundaries

- `domain`: specification, defaults, validation, and sanitized planning.
- `adapters/docker`: release-specific Compose generation.
- `installer/system.ts` and `installer/package-browser.ts`: local package selection, inspection, hashing, and system checks.
- `installer/apply.ts`: Docker orchestration, readiness checks, administrator promotion, and artifact finalization.
- `installer/model.ts`, `installer/server.ts`, and `installer/ui.ts`: request validation, the loopback API, and browser rendering. UI rendering remains separate from deployment logic.
- `scripts`: CoreConfig preparation, enrollment ZIP generation/validation, and Windows certificate installation.

Future `packages` and `artifacts` boundaries may extract the current inspection and artifact code as more release profiles are added. Azure, Federation Hub, and secure certificate delivery remain planned adapters, with no deployed implementation in this alpha.

The standard 5.7 Docker database entrypoint initializes PostgreSQL under `/var/lib/postgresql/15/data`; the Docker adapter mounts persistence at that exact runtime path rather than assuming the upstream image's unused default data path.

For fresh TAK 5.7 builds, `adapters/docker/profile.ts` supplies a digest-pinned PostgreSQL 15.19 Bookworm recipe through Compose `dockerfile_inline` (Compose 2.17+). It updates PostgreSQL 15 alongside PostGIS 3, tests extension creation in a temporary database, installs Java 17 and retains the supplied TAK database entrypoint. The original TAK package is not modified. The bundle's original PostgreSQL 15.1/Bullseye recipe stopped building after the Bullseye PostgreSQL repository was archived in September 2026; see the [PostgreSQL notice](https://www.postgresql.org/message-id/apWm8-epjef2xpkM%40msg.df7cb.de).

Deployment failures retain a sanitized `first-failure.json` and `last-failure.json` in private deployment storage. Recovery validates the record and existing certificate files before allowing completion. It does not recreate a CA or overwrite identities when an earlier phase failed.

This path is release-specific evidence, not a universal TAK default. If TAK 5.6 or another release is selected, the package inspector must independently verify `version.txt`, both Dockerfiles, the database entrypoint, CoreConfig schema/example, certificate scripts, and the actual PostgreSQL data directory. A version adapter may then select the validated path. The installer must fail closed instead of applying 5.7 assumptions to a 5.6 bundle.

## Ubuntu distribution boundary

The Ubuntu package installs immutable application code and a checksum-verified private Node.js runtime under `/usr/lib/tak-installer`. Apt resolves native dependencies. The normal-user launcher verifies Docker access and Compose support, then places deployments under `${XDG_DATA_HOME:-$HOME/.local/share}/tak-installer`. An explicit sudo setup command starts native Docker when needed and grants the invoking user Docker-group access; it does not run the wizard as root or silently refresh the login session.

Ubuntu uses `bsdtar` for the operator-supplied ZIP and Python's standard XML/ZIP libraries for CoreConfig and enrollment artifacts, with OpenSSL validating PKCS#12 passwords. The Windows path retains its validated PowerShell scripts. On native Linux bind mounts, the certificate-generation phase returns certificate-file ownership to the invoking UID/GID. Browser identity/CA import remains explicit; authorized download routes expose only the public CA and selected administrator identities, never arbitrary certificate-directory files.

## Lifecycle contract

Every adapter implements the same conceptual operations:

1. `inspect`: verify prerequisites and package compatibility.
2. `plan`: produce deterministic changes, warnings, and artifact expectations.
3. `generate`: create a secret-safe deployment bundle.
4. `apply`: perform the reviewed mutations.
5. `validate`: prove application readiness and expected listeners.
6. `export`: produce sanitized support data and separately protected private artifacts.

## Secrets

Secrets exist only in ephemeral process input, an approved operating-system secret store, or the operator-selected private artifact destination. Sanitized deployment specifications contain secret references, never secret values.

Each certificate user may reference an individual PKCS#12 password secret. The sanitized plan exposes only whether the user selected the shared or individual mode. During apply, the certificate stage resolves the per-user secret (falling back to the shared certificate secret), uses it for that user's `.p12`, and passes the same value to that user's private enrollment preference. Passwords must not appear in command output, logs, manifests, artifact inventories, or Git.

The future delivery boundary consumes only finalized per-user packages, their authorization metadata, and explicitly allowlisted public trust artifacts such as `ca.pem`. It does not receive the CA private key or unrestricted `certs/files` archive. Microsoft Entra ID and local-account authentication terminate at the delivery service, which issues short-lived, single-purpose download authorization and records security audit events without logging package contents or passwords. Administrator access to another user's package or to `ca.pem` is a distinct audited authorization decision; the portal exposes the public CA fingerprint for out-of-band federation verification.
