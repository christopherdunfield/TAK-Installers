# Security model

- Never commit TAK distribution packages, private keys, certificate bundles, passwords, database credentials, generated environment files, or live deployment declarations.
- A `.p12`, `.pfx`, or JKS file is always treated as secret-bearing even if its password is believed to be temporary.
- The complete `certs/files` ZIP and user enrollment ZIPs are private outputs. The current guided installer stages them under the ignored `runtime/` directory; operators must copy downloads to an approved secure location. They are never committed or included in support bundles.
- Sanitized results may include certificate subject, issuer, serial number, validity, and fingerprints, but never private-key bytes or passwords.
- The server certificate identity is the public hostname. Container names are independent runtime identifiers.
- Admin UI access uses a client certificate. Importing a CA alone is not an administrator identity.
- Windows administrator certificate installation uses .NET certificate APIs against `CurrentUser\My` and `CurrentUser\Root`. The private key is persisted for that user without requesting exportability; no machine-wide store or execution-policy change is required.
- Ubuntu runs the wizard as the normal user, stores data under a private XDG directory, and uses an explicit sudo command for Docker-group access. Docker group membership grants administrator-equivalent access. Linux browser import uses session-authorized, allowlisted administrator PKCS#12 and public CA downloads; no CA private-key download is added to that route and system trust is not changed automatically.
- Certificate validation checks for a private key and a CA basic-constraints extension before import. The `-ValidateOnly` script switch validates input without opening certificate stores for modification. Regression tests use temporary synthetic certificates outside the repository and remove them afterward.
- Federation trust material is distinct from local client trust. Exposing federation ports does not establish trust or a connection.
- Generated files are written with restrictive permissions where the host platform supports them.

Before publishing a change, run a secret scan and inspect the staged file list manually.
