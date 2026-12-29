# ChatGPT integration — Sheets import (v3.6.4)

The Sheets import is opt-in. The original MCP design below is retained as a development reference only; it is not the deployed transport. No credentials are included.

## Contract
POST /v1/entries: authenticated entries:write scope; stable UUID per approved entry; strict schema and bounded request size. Owner derived from verified identity, never request body. Same ID and canonical payload hash returns existing receipt; different hash returns 409. Insert atomically using primary key.
GET /v1/inbox: authenticated inbox:read scope, owner-bound, bounded pagination; no caching.
POST /v1/ack: authenticated inbox:ack scope; idempotent acknowledgement only after successful local persistence. Retain tombstones after payload purge.
No delete or overwrite endpoint for ChatGPT.

Payload: schema version, entry ID, explicit local calendar day, meal, name, amount, unit, basis (100 g or 100 ml), energy kcal, protein, fat, available carbohydrate and fibre per basis. Validate finite nonnegative numbers, unit consistency and calendar date. Missing nutrition requires explicit review, never silent zero. Convert to portion totals once, using existing app conventions. Do not subtract fibre from EU available carbohydrate.

## Security gates
Select supported OAuth provider and verify issuer, audience, expiry, signature and scopes. Use PKCE for public clients, short-lived tokens, no secrets in repository. Separate app and ChatGPT scopes; bind inbox to one primary diary/device initially. Exact allowed browser origin; CORS is not authentication. Rate limits, no nutrition payloads in logs, no cache. MCP tool must require explicit user approval before write; confirm actual ChatGPT account support before implementation. No live credentials in tests.

## Local import
Keep lehmanns-keto-v1. Add imported ID ledger in same atomic diary write as appended food records; preserve unknown fields, existing records and backup compatibility. Use existing stale-write guard and rollback on failure; acknowledge only after successful save. Preserve tombstones on deletion. Old backup restore requires reconciliation before resuming imports. Do not automatically merge multiple devices. Use feature flag off by default.

## Acceptance gates
Test repeated and concurrent submission, conflicting ID, unauthorized access, cross-owner access, expired token, invalid payload, offline/retry, crash after save before ack, storage failure, stale tab, backup/restore, deletion and legitimate identical meals. Regression test OCR, barcode, training, weight and saved foods. No production merge or deployment until review.

## Sheets transport (development alternative)

The MCP design above is retained for reference. Instead, ChatGPT writes explicitly approved rows to a private Google Sheet; the service account has Viewer access only and the Worker requests the Sheets read-only OAuth scope. Entry UUIDs must be stable for retries. Status TEST, DRAFT and REVIEW are never sent to the app; only APPROVED is eligible after user's review. Missing values, unknown units, incomplete nutrition, conflicting IDs and future dates are rejected, not coerced. Only grams and millilitres are supported initially. No server acknowledgement or clearing of the sheet: local ledger makes retries idempotent on this device. A backup restore retains the union of imported ID hashes to avoid reinserting deleted or lost entries; intentionally restored missing entries must be reconciled manually. Device-to-device syncing is not supported.

Deploy sheets-worker.js only to the separate Sheets worker after setting KETO_SHEET_ID (spreadsheet ID), GOOGLE_SERVICE_ACCOUNT_JSON and KETO_SYNC_TOKEN as secrets. Do not copy secret values into the repository. Browser origin is restricted to https://lehmann76-wq.github.io; browser CORS is not auth. The app asks for the token for each read, and clears it after use. The route returns approved rows only, capped at 1000 inbox rows. If the limit is reached, stop and reconcile/archive rows manually, preserving local ledger and backups. No secret or user diary data in code, logs or tests. The UI is manual, no auto-fetch or auto-import.

Release checks: authenticated Worker and Sheets read were verified live; the import UI, selected-entry confirmation, totals and duplicate blocking were tested in a separate local browser diary using a simulated Worker reply. Unit tests cover the ledger and Worker authentication/CORS. Live browser import remains to be verified using the owner's token. Create a current backup before switching versions; preserve the primary diary/device and do not clear browser storage.
