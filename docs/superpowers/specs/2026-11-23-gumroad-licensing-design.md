---
name: milestone-15-gumroad-licensing-design
description: Design specification for Gumroad license key activation and offline verification for TIYAN AI Windows release
metadata:
  type: project
---

# Milestone 15 Design: Gumroad License Activation & Offline Verification

[[tiyan-ai-project]]
[[tiyan-environment]]

## Intent & Why
To enable commercial distribution of TIYAN AI on Windows, we need robust license verification. Users purchasing TIYAN AI via Gumroad receive a license key. The app verifies this key against the Gumroad API (`api.gumroad.com/v2/licenses/verify`) with `increment_uses_count=true` on first activation and `false` on silent background re-checks. To support offline usage, successful activations are cached locally with an HMAC signature stored securely in the local SQLite database (`tiyan.db`).

## Goals, Non-Goals, and Anti-Goals
- **Goals**:
  - Secure Gumroad license verification screen in the Settings tab and startup guard.
  - SQLite persistence of license state (`license_key`, `product_id`, `purchaser_email`, `license_status`, `signature`, `last_verified_at`).
  - Offline resilience via HMAC-signed cached tokens so offline flights or air-gapped systems still allow full app access.
  - Clear UI feedback on successful activation, invalid key, network timeout, or expired license.
- **Non-Goals**:
  - Complex remote server C2 or license revocation push notifications.
- **Anti-Goals**:
  - Forcing an internet connection on every app launch.

## Approaches Considered
1. **Pure Online Check**: Simple, but locks out offline users and fails if Gumroad API is down. Rejected.
2. **Pure Offline Key File**: Easy to tamper with or bypass. Rejected.
3. **Combined Approach (Selected)**: Online verification via Gumroad API on first activation + HMAC-signed local SQLite caching for offline validation. Fully supports user requirements.

## Architecture & Data Flow
1. **Frontend (`SettingsTab.tsx` / `LicenseModal.tsx`)**: User enters license key.
2. **Main IPC (`src/main/services/licenseService.ts`)**:
   - Calls `https://api.gumroad.com/v2/licenses/verify` with `product_id` and `license_key`.
   - On success, generates an HMAC signature using a local device fingerprint / app secret, and stores in SQLite table `licenses`.
3. **Startup & Background Check**:
   - On app startup, checks local SQLite cache. If a valid HMAC signature exists, unlocks app immediately.
   - Performs a silent background re-check if online.
