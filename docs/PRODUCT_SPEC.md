# Product specification

## Operator workflow

The finished installer guides an operator through these decisions:

1. Select the workload: TAK Server, or TAK Server plus Federation Hub when that adapter is validated.
2. Select a legitimately obtained TAK package and detect its version and package family.
3. Select the target platform. Docker is first; Azure follows.
4. Name the deployment, server, containers, network, volumes, and future cloud resources.
5. Configure CPU, memory, storage, database placement, and persistence.
6. Assign host ports to named TAK services. The installer explains each service rather than presenting unlabeled numbers.
7. Set the public server identity/FQDN used for TLS certificates and client connection packages.
8. Add one or more certificate users, designate at least one administrator, and choose a confirmed individual `.p12` password or the shared certificate password for each user.
9. Review a plan showing resources created, reused, changed, exposed, and generated.
10. Apply only after validation succeeds.
11. Validate containers, TAK logs, authenticated endpoints, TLS identity, client connectivity, and federation listeners.
12. Export private artifacts to the operator-selected secure destination.

## Required outputs

Every successful deployment ultimately produces:

- a sanitized deployment result with no secret values;
- an operator bundle containing the complete deployed `certs/files` directory as a ZIP;
- `ca.pem` and root trust material;
- one enrollment ZIP per selected user;
- each enrollment ZIP containing a `.pref`, `<user>.p12`, `truststore-root.p12`, and `MANIFEST/manifest.xml`;
- each user's selected password protecting that user's `.p12` and matching `clientPassword0` in only that user's private `.pref`;
- administrator certificates created from the named user certificate and promoted with TAK's `UserManager.jar certmod -A` workflow;
- hashes and an artifact inventory without private-key contents or passwords.

User-entered passwords are write-only fields. The specification and sanitized plan store secret references and password mode only; they never store or redisplay plaintext. The CA/truststore password remains a distinct deployment secret. A user may inherit the shared certificate password or select an individual password, which the apply stage passes to that user's certificate-generation process only.

## Future certificate delivery

The installer will eventually offer an optional secure distribution service for validated per-user enrollment packages. The preferred user experience is a dedicated portal using Microsoft Entra ID, with hardened local login available only when the operator enables it. SFTP may be provided as a separate delivery adapter for managed-file-transfer environments.

The service must map an authenticated identity to specific certificate packages, prevent ordinary users from browsing or downloading other users' files, and keep the operator-only `certs/files` archive and CA private keys unavailable. Certificate-delivery administrators may download any user's enrollment package and the deployment's public `ca.pem` for federation trust exchange. Every administrator download is audited and uses an expiring grant.

The portal identifies `ca.pem` as public trust material and shows its subject, issuer, validity, and SHA-256 fingerprint so federation partners can verify it out of band. The CA private keys—including `ca-do-not-share.key` and `root-ca-do-not-share.key`—are never copied into the delivery service. Packages are stored encrypted and delivered through expiring, auditable grants with configurable download limits. Revocation, package replacement, retention, and secure deletion are required before this capability is considered production-ready. Certificate passwords remain separate secrets and are not displayed alongside downloadable packages.

## Port model

Ports are defined by role and may be remapped on the host. Initial roles are:

| Role | Typical port | Default state | Purpose |
| --- | ---: | --- | --- |
| `clientTls` | 8089 | enabled | ATAK/WinTAK TLS messaging |
| `webtak` | 8443 | enabled | WebTAK and secure API |
| `federationHttps` | 8444 | enabled | Federation HTTPS connector |
| `certificateEnrollment` | 8446 | enabled | Username/password certificate enrollment |
| `adminWeb` | 8451 | enabled | Certificate-authenticated administration UI |
| `federationV1` | 9000 | disabled | Legacy federation listener |
| `federationV2` | 9001 | enabled | Current federation listener |
| `federationToken` | 9002 | disabled | Optional token-auth federation |
| `fedhubAdmin` | 9100 | disabled | Federation Hub administration UI |
| `fedhubBroker` | 9102 | disabled | Federation Hub broker listener |

The plan fails when enabled host ports collide. Merely exposing a port never implies that its backing TAK or FedHub service is configured.

## Sizing

The standard production baseline warning is 4 CPU cores, 8 GiB RAM, and 40 GiB storage for TAK Server. Smaller profiles are allowed only when explicitly marked evaluation and are never labeled production-ready. Federation Hub is separately sized and deployed as its own workload.

## Package policy

The repository does not redistribute TAK packages. The operator selects a local official package. The installer records package name, detected version, family, and SHA-256 in the plan, then stages it only in an ignored working directory.

Package compatibility is determined from archive contents, not the filename alone. Each supported release records its validated Dockerfiles, entrypoints, configuration schema, certificate tooling, Java/PostgreSQL versions, and persistence paths. TAK 5.6 and 5.7 are separate compatibility profiles even when their high-level deployment workflow looks similar.

## Non-goals for the first Docker milestone

- automatic TAK.gov authentication or package download;
- production support for hardened/Iron Bank images;
- Azure resource creation;
- Federation Hub deployment;
- claiming success solely because Docker created containers.
