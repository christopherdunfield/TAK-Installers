# Roadmap

## Phase 1 - Docker configuration compiler

- Versioned deployment specification and validation.
- Operator-supplied package metadata.
- Docker Compose bundle generation.
- Named services and arbitrary host-port mapping.
- Resource, naming, user, and administrator planning.
- Secret-safe samples and tests.

## Phase 2 - Docker deployment engine

- Inspect and safely extract standard TAK Docker release bundles.
- Generate CoreConfig, certificate metadata, and connector configuration from the plan.
- Build and start TAK/PostgreSQL containers with persistent storage.
- Generate root, server, normal-user, and administrator certificates.
- Promote selected certificate identities using `UserManager.jar certmod -A`.
- Validate authenticated WebTAK/admin endpoints, client TLS, and federation listeners.
- Bundle the full `certs/files` directory and validated per-user enrollment ZIPs.
- Add backup, restore, upgrade, rollback, and diagnostics commands.

## Phase 3 - Guided installer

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
