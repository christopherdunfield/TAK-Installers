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
- `packages`: inspection and staging of operator-supplied TAK distributions.
- `adapters/docker`: Compose generation, apply lifecycle, and Docker validation.
- `adapters/azure`: future Azure resources and ACI/other hosting decisions.
- `workloads/fedhub`: future package-specific FedHub configuration and validation.
- `artifacts`: certificate inventory, admin promotion, full certificate archive, enrollment preferences, manifests, and ZIP validation.
- `ui`: future guided installer; it must not contain deployment logic.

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
