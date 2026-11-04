# Changelog

## 0.2.0-alpha.0 - November 4, 2026

- Added the guided local Windows installer for standard TAK Server 5.7 Docker packages, including configurable resources, identities, users, passwords, and host ports.
- Added Docker build/startup orchestration, certificate generation, administrator promotion, completion recovery, and private enrollment downloads.
- Replaced hidden Windows file dialogs with in-page package browsing and added bounded startup/package checks with retry and control recovery.
- Fixed current-user administrator certificate installation using .NET certificate stores without changing PowerShell execution policy.
- Recorded operator-confirmed Docker deployment, administrator web login, and automatic WinTAK connection from the generated enrollment ZIP.
- Added regression coverage for Docker compatibility, installer requests, browsing, timeouts, and certificate validation.

This remains an alpha. TAK 5.6, ATAK end-to-end validation, federation, Azure, backup/restore, upgrades, rollback, and load testing remain follow-up work; see the roadmap and validation record.

## 0.1.0-alpha.0

- Initial versioned deployment specification, validation, sanitized planning, and Docker bundle generation.
