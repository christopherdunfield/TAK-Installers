# Validation record

## Windows / TAK 5.7 checkpoint - November 4, 2026

This checkpoint covers the standard TAK Server `5.7-RELEASE-32` Docker package on Windows with Docker Desktop's Linux engine. It records one successful operator workflow, not a production-readiness certification or proof that every optional service works.

### Operator-confirmed results

- The guided Docker deployment completed successfully.
- Retrying administrator certificate installation after the import-script fix succeeded, and the operator logged into the TAK web UI.
- Importing the generated WinTAK enrollment ZIP established an automatic client connection.

These are operator-reported results from the live installation. Automated tests do not deploy TAK or connect WinTAK.

### Fixes included

- Replaced separate PowerShell file dialogs with an authenticated in-page folder and ZIP browser. Hidden dialogs had accumulated and occupied browser connections, preventing package inspection requests from starting.
- Added startup timeouts and retry, bounded archive inspection and hashing, visible inspection status, and control recovery after errors. Navigation no longer waits for recovery discovery after Docker readiness succeeds.
- Accept quoted ZIP paths and invalidate an inspection when the operator edits the path.
- Replaced Security/PKI PowerShell cmdlets in administrator certificate installation with .NET certificate-store APIs. Verify private-key availability and CA trust after import, and allow retry without redeployment or installer restart.

### Automated verification

Run from the repository directory on Windows with Node.js 22 or later:

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run build
git diff --check
```

At this checkpoint, TypeScript checking, compilation, and all 18 tests across six test files passed on Windows. Tests cover deployment specifications, Docker bundle generation, request sanitization, startup and inspection timeout recovery, local file browsing, unsupported-package handling, and certificate validation without the Security/PKI modules. Certificate tests reject wrong passwords, missing private keys, and non-CA trust inputs without changing Windows trust. The Windows certificate test is skipped on other platforms.

The live package-browse and inspection API calls also completed successfully. TAK 5.6 was detected and blocked as unsupported; it was not deployed by this workflow.

### Remaining validation

- ATAK enrollment ZIP import and connection.
- Federation connection, trust, and policy behavior.
- Automated authenticated endpoint checks beyond listeners and startup logs.
- Backup/restore, upgrade, rollback, representative load, and long-duration operation.
- Additional TAK release profiles and Linux operator workflows.

Distribution packages, deployment records, logs, passwords, certificate material, and generated enrollment ZIPs remain private ignored runtime data and are not part of this checkpoint's source commit.
