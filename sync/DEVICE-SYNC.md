# Lehmanns Keto v3.7.0 — device sync candidate (NOT deployed)

## Rollback and preflight

- Production baseline: main at `6e11ffabdc51ca236e1aed4b91df3bfd490325cc`; backup branch `backup/v3.6.4-before-device-sync`.
- Candidate branch: `dev/v3.7.0-device-sync`. Do not merge main before explicit approval.
- On both iPhone and Mac, open Overblik → Sikkerhedskopi → Hent sikkerhedskopi. Save the two files privately and independently; verify they open and contain the respective data. Do not clear browser data or uninstall the PWA.
- Existing Sheets Worker, Google service account, sheet and MCP Worker are unchanged.
- Create a **separate** test D1 database and test Worker, use only synthetic data and separate codes. Test on a browser preview origin explicitly permitted by the test Worker, with a matching client URL. Never allow arbitrary origins in production.
- Production uses a dedicated D1 database, Worker `lehmann-keto-diary-sync`, D1 binding `DIARY_DB`, secret `DIARY_SYNC_AUTH`. Apply diary-schema.sql. Deploy diary-worker.mjs as an ES module only after approval. Keep the existing Workers untouched.

## Secret setup (locally; never in Git, chat, logs, screenshots or Sheets)

Generate a 32-byte random master code (64 lowercase hexadecimal characters). Keep it in a password manager. From repository root on a trusted local machine with Node 20+:
```sh
node --input-type=module -e 'import {randomBytes} from "node:crypto"; import "./sync/diary-core.js"; const code=randomBytes(32).toString("hex"); const {auth}=await KetoDiaryCore.keys(code); console.log("PRIVATE DEVICE CODE:",code); console.log("CLOUDFLARE SECRET DIARY_SYNC_AUTH:",auth)'
```
The private device code is used on both devices; only the derived auth value goes in the new Worker's encrypted secret. Do not share either. The derived authentication and AES-GCM keys use separate HKDF contexts. The server stores ciphertext, IV and revision; it cannot derive the encryption key from the authentication secret. Losing the master code prevents decrypting previous cloud versions. Keep private offline backups. Optional remembered code persists in localStorage on a trusted device; anyone with access to that origin's scripts/storage can read it. No background sync when the app is closed, no authentication using Origin alone.

## Synchronization and risks

- Existing app data key and backup format stay unchanged. Sync is opt-in. The server stores immutable encrypted snapshots; each PUT is conditional on the latest revision and history is retained. No raw diary data is sent to Google Sheets from this module.
- Sync runs on foreground today/overview screens, after saves, online/focus, or every 30 seconds. Edits and dialogs defer cloud application. Manual sync available. An interrupted or stale request retries conservatively. Web Locks required for multi-tab sync; stale app tabs must reload.
- First device explicitly initializes an empty cloud; second device compares both histories. No common ancestor means divergent categories require explicit review. For food/training lists with compatible import history, user can combine exact matches by maximum multiplicity. Distinct append-only changes on a shared base merge automatically (food/training only, no changed import ledger). Other same-category concurrent edits/deletions are conflicts. No last-write-wins. No blanket deduplication by food name/date: identical legitimate meals may recur. Legacy records without stable IDs cannot always be matched; compare backups before choosing. Choosing one side replaces the whole category; both backups are available and local overwritten data is also held as the last recovery copy. Import ledger IDs/hashes preserved so deleting an imported item cannot cause automatic reimport. Different hashes for one ID stop sync for manual remediation.
- A restored old snapshot must not automatically delete newer cloud records: disconnect before restore, clear local common ancestor and explicitly reconcile on next pairing. Backup before restoring.
- Snapshots capped at 1 MB plaintext. If quota, payload limit, invalid data, missing key or network failure occurs, sync stops/retries without clearing local diary. D1 history grows indefinitely in this candidate; evaluate storage limits and explicit encrypted backup/retention policy before production. Server history is not a substitute for independent backups.
- Rollback main to the verified pre-sync version only after backing up latest diary from both devices; v3.6.4 reads the unchanged diary format. Do not delete the database/history or old backups.

## Tests

```sh
node --check app.js
node --check sync/diary-core.js
node --check sync/diary-client.js
node --check sync/diary-worker.mjs
node sync/test-inbox.mjs
node sync/test-diary.mjs
node sync/test-diary-client.mjs
```

Local tests use synthetic data, simulated DOM/storage/transport and mock D1; SQLite SQL semantics checked separately. No physical iPhone, Mac browser or real D1 deployment has been tested by these tests.

Before go-live:
1. Backup both actual devices, validate both copies, retain v3.6.4 rollback.
2. Stage only with synthetic data; check access rejected without/wrong secret, unauthorized origins, malformed/oversize requests, and two concurrent revisions on actual D1.
3. Test installed iPhone PWA and Mac browser: first pairing, reopen with remembered code, each direction, two simultaneous changes, same-category conflict, removal, repeat import, offline/reconnect, stale tab, backup/recovery, restore, update from v3.6.4. Verify food/training/weight/favorites/recipes/OCR/barcodes and existing ChatGPT import. Do not use real diary until approval.
4. Ask owner for explicit go-live approval; deploy dedicated production Worker and merge app only afterwards. Verify first real pairing using backup copies and explicit conflict choices.
