# TAK Installer repository instructions

This repository contains reusable installer source, sanitized examples, and tests. It must never contain TAK distribution packages, generated deployments, passwords, database credentials, private keys, PKCS#12/JKS files, complete `certs/files` directories, or enrollment ZIPs.

Treat deployment profiles as versioned input specifications. Platform-specific behavior belongs behind adapters. Docker is the first supported target; Azure and Federation Hub remain explicit future adapters until independently validated.

Every deployment path must support a plan phase, an apply phase, readiness validation, and a sanitized result export. Resource creation alone is not deployment success.

Preserve user-selected port mappings, resource names, server identities, users, and administrator roles. Validate duplicate ports and unsafe combinations before generating or applying a deployment.
