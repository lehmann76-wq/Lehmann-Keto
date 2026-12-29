# ChatGPT integration — development only

Production main and local diary remain unchanged. No deployment configuration or credentials are included.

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
