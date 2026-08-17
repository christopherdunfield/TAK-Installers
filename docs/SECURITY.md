# Security model

- Never commit TAK distribution packages, private keys, certificate bundles, passwords, database credentials, generated environment files, or live deployment declarations.
- A `.p12`, `.pfx`, or JKS file is always treated as secret-bearing even if its password is believed to be temporary.
- The complete `certs/files` ZIP and user enrollment ZIPs are private outputs. They are created outside the repository and are never included in support bundles.
- Sanitized results may include certificate subject, issuer, serial number, validity, and fingerprints, but never private-key bytes or passwords.
- The server certificate identity is the public hostname. Container names are independent runtime identifiers.
- Admin UI access uses a client certificate. Importing a CA alone is not an administrator identity.
- Federation trust material is distinct from local client trust. Exposing federation ports does not establish trust or a connection.
- Generated files are written with restrictive permissions where the host platform supports them.

Before publishing a change, run a secret scan and inspect the staged file list manually.
