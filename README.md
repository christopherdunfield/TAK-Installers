# TAK Installer

TAK Installer is a Docker-first deployment planner for repeatable TAK Server installations. The long-term product will let an operator select a TAK package/version, ports, platform, resource names, server identity, users, administrators, certificate behavior, and optional Federation Hub workload from one guided installer.

## Current milestone

The repository currently provides the first safe foundation:

- a versioned deployment specification;
- validation for names, users, resources, and duplicate ports;
- a Docker deployment plan and Compose-bundle generator;
- sanitized sample profiles;
- explicit artifact contracts for the full `certs/files` archive and per-user enrollment ZIPs;
- architecture seams for Azure and Federation Hub adapters.

This alpha does **not** download TAK software. The operator supplies a legitimately obtained TAK Docker release bundle. TAK packages, certificates, keys, passwords, and generated bundles are excluded from Git.

## Quick start

```powershell
npm install
npm run check
npm test
npm run cli -- plan examples/docker-basic.json
npm run cli -- generate examples/docker-basic.json --output output/docker-basic
```

The generated bundle contains a reviewed `compose.yaml`, `.env.example`, sanitized plan, and operator instructions. Applying a deployment and producing live certificates are deliberately separate from generation in this first milestone.

## Product phases

1. Docker plan and bundle generation.
2. Docker apply, readiness checks, certificate generation, admin promotion, and enrollment packaging.
3. Guided desktop/web wizard.
4. Azure deployment adapter.
5. Federation Hub package and workload adapter.

See [Product specification](docs/PRODUCT_SPEC.md), [Architecture](docs/ARCHITECTURE.md), and [Roadmap](docs/ROADMAP.md).
