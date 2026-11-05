# Roadmap

## Validated checkpoint - November 4, 2026

The operator confirmed TAK 5.7 Docker deployment, Windows administrator certificate installation and web UI login, and automatic WinTAK connection using the generated enrollment ZIP. Startup and inspection timeout recovery, in-page package browsing, and module-independent certificate validation have regression coverage. See [Validation record](VALIDATION.md).

ATAK import, federation, Linux certificate installation, backup/restore, upgrades, and rollback remain outside this checkpoint. Automated authenticated readiness checks remain a follow-up to the operator-confirmed admin and client connections.

## Phase 1 - Docker configuration compiler

- Versioned deployment specification and validation.
- Operator-supplied package metadata.
- Docker Compose bundle generation.
- Named services and arbitrary host-port mapping.
- Resource, naming, user, and administrator planning.
- Secret-safe samples and tests.

## Phase 2 - Docker deployment engine

The standard TAK Server 5.7 Docker apply path is implemented in alpha. Backup/restore, upgrades, rollback automation, broader release adapters, and deeper authenticated validation remain planned.

- Inspect and safely extract standard TAK Docker release bundles.
- Add explicit TAK 5.6 and 5.7 compatibility fixtures and independently validate their PostgreSQL data paths and configuration differences.
- Generate CoreConfig, certificate metadata, and connector configuration from the plan.
- Build and start TAK/PostgreSQL containers with persistent storage.
- Generate root, server, normal-user, and administrator certificates.
- Promote selected certificate identities using `UserManager.jar certmod -A`.
- Validate authenticated WebTAK/admin endpoints, client TLS, and federation listeners.
- Bundle the full `certs/files` directory and validated per-user enrollment ZIPs.
- Add backup, restore, upgrade, rollback, and diagnostics commands.

## Phase 3 - Guided installer

The local Windows browser wizard and Windows ZIP packaging are implemented in alpha. An Ubuntu amd64 `.deb` with native configuration and enrollment helpers has automated packaging/runtime coverage; clean-machine Linux deployment and browser validation remain pending. Configuration-only export remains planned.

- Reuse the domain and adapter APIs in a non-technical wizard.
- Package for Windows first, with Linux support retained.
- Show plan/apply progress and actionable readiness failures.
- Support configuration export without deployment.

## Phase 4 - Azure adapter

- Select Azure subscription, region, resource group, naming, compute, persistence, PostgreSQL, and DNS profile.
- Model platform port limits before apply.
- Use secure secret references and sanitized generated templates.
- Validate public DNS, TLS identity, storage, database, endpoints, and federation after deployment.

## Phase 5 - Federation Hub

- Detect and validate the FedHub package/version independently of TAK Server.
- Model FedHub's policy manager, plugin manager, admin UI, broker, optional MongoDB/MFDT, certificates, ports, and resource sizing.
- Support standalone Hub and TAK-plus-Hub plans without conflating their trust stores or lifecycle.
- Require end-to-end connection and policy validation before labeling a deployment successful.

## Phase 6 - Secure certificate delivery

- Offer an optional dedicated certificate-delivery service after certificate generation and enrollment ZIP validation.
- Support a browser portal authenticated through Microsoft Entra ID and, when explicitly enabled, hardened local accounts.
- Evaluate SFTP as an alternative delivery adapter for environments that require managed file transfer.
- Authorize every download by deployment and certificate identity so users can retrieve only their own enrollment package.
- Give certificate-delivery administrators audited access to any user's enrollment package and the deployment's public `ca.pem` for federation trust exchange.
- Use encrypted private storage, short-lived download grants, configurable expiration and download limits, revocation, and complete audit events.
- Keep certificate delivery isolated from WebTAK and the TAK administration UI; never expose the complete `certs/files` archive or CA private keys to ordinary users.
- Label `ca.pem` as public trust material, display its SHA-256 fingerprint and certificate identity, and never place `ca-do-not-share.key` or `root-ca-do-not-share.key` in the delivery service.
- Allow administrators to regenerate, replace, disable, and securely remove an individual user's package without exposing its password.
