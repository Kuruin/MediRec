# Database, auth and storage: Supabase vs alternatives

Research for issue #8 (map: #1). Facts checked on 2026-12-04 against first-party docs, cited inline. Where a primary source could not be confirmed, it says so.

## Question

Is Supabase (Postgres + pgvector, Auth, Storage, RLS, `ap-south-1`) the right platform for MediSynth? Compared with Neon + Clerk/Auth.js + S3/R2, Firebase, AWS RDS + Cognito + S3 (Mumbai), and self-hosted Postgres. Criteria: India region for every component, RLS from a separate FastAPI backend, free-tier limits and pausing, phone auth, DPDP posture, lock-in.

## Summary table

| | India region: DB / auth / storage | RLS-as-user from FastAPI | Free tier | Phone OTP in India | Lock-in |
|---|---|---|---|---|---|
| **Supabase (Mumbai)** | Yes / Yes / Yes (CDN caveat) | Yes, native pattern | 500 MB DB, 1 GB files, 50k MAU, 2 projects; **pauses after 1 week idle** | Via Send SMS hook to an Indian DLT provider (e.g. MSG91), free plan included | Low for data (plain Postgres); medium for Auth |
| **Neon + Clerk + R2** | **No / No / No** | Yes for Postgres, Clerk JWTs | Neon 0.5 GB/project; scales to zero (5 min) | Clerk SMS, US-hosted | Low (Neon), medium (Clerk) |
| **Neon + Auth.js + S3 Mumbai** | **No** (Neon) / yes (self-run) / yes | Yes, hand-built | As above | Build it yourself | Low |
| **Firebase** | Firestore and Storage yes; **Auth has no region choice** | **No** Postgres RLS; server SDK bypasses rules | Spark: no Storage, no phone auth; Blaze required | Yes, Blaze only, per SMS | High |
| **AWS RDS + Cognito + S3** | Yes / Yes / Yes | Yes, hand-built | 6-month free plan + up to $200 credits; Cognito 10k MAU free | Yes via SNS, needs DLT IDs and leaving SMS sandbox | Low (RDS), medium (Cognito) |
| **Self-hosted Postgres (or self-hosted Supabase)** on a Mumbai VM | Yes, wherever the VM is | Yes | Only what credits cover | Whatever you wire up | None, but you run backups, patching, HA |

## Findings by criterion

### 1. India-region availability

- **Supabase**: `ap-south-1` (South Asia, Mumbai) is a selectable region ([Supabase regions](https://supabase.com/docs/guides/platform/regions)). The residency FAQ says "Your PostgreSQL database, as well as Auth service and Storage objects are hosted in that region, alongside backups" ([Data residency FAQ](https://supabase.com/legal/privacy-resources/data-residency-and-transfers-faq)). Listed exceptions: account/billing data, support access by global staff, usage telemetry and logs (stored in the EU), and Storage files that "may be cached or served through a global CDN". Supabase also says it does not guarantee data never leaves the region. The DPA commits to storing and "primarily" processing in the chosen region ([DPA](https://supabase.com/legal/customer-resources/data-processing-addendum)).
  - Implication: logs must not contain health data (keep PII out of SQL text and error messages), and report files should be served only via short-lived signed URLs (already the README plan), accepting that edge caching may touch them.
- **Neon**: no India region. Asia options are Singapore and Sydney only ([Neon regions](https://neon.com/docs/introduction/regions)). Fails the residency given.
- **Clerk**: "Clerk does not offer regional data residency or region selection" and production is US-hosted ([Clerk security](https://clerk.com/security.md)). Fails residency for phone numbers and identities.
- **Cloudflare R2**: jurisdictions are only `eu`, `fedramp`, `us`; `apac` is a best-effort location hint, not a guarantee, and there is no India option ([R2 data location](https://developers.cloudflare.com/r2/reference/data-location/)). Fails.
- **Firebase**: Firestore supports `asia-south1` (Mumbai) ([Firestore locations](https://docs.cloud.google.com/firestore/docs/locations)); Storage buckets have a chosen location ([Firebase locations](https://firebase.google.com/docs/projects/locations)). Firebase Authentication does not appear on the locations page and has no location setting; a Google issue-tracker report confirms Identity Platform has no storage-location option ([issue 322471351](https://issuetracker.google.com/issues/322471351)). Treat Auth as not India-resident.
- **AWS**: Cognito user pools have an `ap-south-1` endpoint (also Hyderabad `ap-south-2`) ([Cognito endpoints](https://docs.aws.amazon.com/general/latest/gr/cognito_identity.html)). RDS for PostgreSQL and S3 run in Mumbai (well known; not re-verified on a page here). All three components can be India-resident.
- **Self-hosted**: resident wherever the VM sits (e.g. an EC2/Lightsail or Indian VPS in Mumbai).

### 2. RLS-as-user from a separate backend

The README pattern: FastAPI verifies the user's JWT, opens a transaction, runs `SET LOCAL ROLE authenticated` and sets the JWT claims, so Postgres RLS enforces the same rules again.

- **Supabase supports this directly.** `auth.uid()` reads the `request.jwt.claim.sub` setting ([auth schema init script](https://raw.githubusercontent.com/supabase/postgres/develop/migrations/db/init-scripts/00000000000001-auth-schema.sql)); the current hosted definition also falls back to `request.jwt.claims->>'sub'` ([Supabase KB](https://supabase.com/kb/troubleshooting/permission-errors-when-granting-custom-roles-access-to-the-auth-schema), [GUC discussion](https://github.com/orgs/supabase/discussions/19695)). Supabase's own RLS testing guidance uses exactly `set local role authenticated;` plus `set local request.jwt.claim.sub = '<uuid>'` ([RLS docs](https://supabase.com/docs/guides/database/postgres/row-level-security)). So per request:
  ```sql
  begin;
  set local role authenticated;
  select set_config('request.jwt.claims', '<verified claims json>', true);
  select set_config('request.jwt.claim.sub', '<user uuid>', true);
  -- queries
  commit;
  ```
  Requirements: the backend's login role must be granted membership in `authenticated` and must **not** have `BYPASSRLS`; claims must be set only from a verified token; `set local`/`set_config(..., true)` only works inside a transaction, so use the session pooler or a transaction per request with the transaction pooler. Verify tokens in FastAPI against the project JWKS (`/auth/v1/.well-known/jwks.json`, ES256 recommended; legacy HS256 secret "not recommended for production") ([signing keys](https://supabase.com/docs/guides/auth/signing-keys)). Avoid `or auth.uid() is null` fallbacks, which fail open ([RLS docs](https://supabase.com/docs/guides/database/postgres/row-level-security)).
- **Neon / RDS / self-hosted**: plain Postgres RLS works the same way, but there is no `auth` schema; you write your own `current_setting('app.user_id')` helper. Neon's `auth.user_id()` is tied to its Data API, not documented for direct connections ([Neon RLS](https://neon.com/docs/guides/neon-rls)).
- **Firebase**: no Postgres RLS in Firestore. Security Rules protect client SDK access only; "The server client libraries bypass all Cloud Firestore Security Rules" ([Firestore security](https://firebase.google.com/docs/firestore/security/get-started)). The second layer of defence in the README is impossible with a FastAPI backend.

### 3. Free tiers and pausing

- **Supabase Free**: 500 MB database (Nano, shared CPU, 0.5 GB RAM, 60 direct connections), 1 GB file storage, 50k MAU, 5 GB egress, 2 active projects. "Free projects are paused after 1 week of inactivity"; Pro is $25/month and is never paused ([pricing](https://supabase.com/pricing), [compute](https://supabase.com/docs/guides/platform/compute-and-disk)). Paused projects are restorable from the dashboard for up to a year; after that, backups and Storage objects can be downloaded ([project pausing](https://supabase.com/docs/guides/platform/free-project-pausing)).
  - Mitigation for a student team: a scheduled ping (the ARQ worker or a GitHub Actions cron hitting the DB) keeps it active; or move to Pro for the submission month.
  - 1 GB of file storage is the tightest limit: a few hundred scanned PDFs. Compress uploads, or keep files in S3 Mumbai if credits allow.
- **Neon Free**: 0.5 GB per project, 100 CU-hours/month, always scales to zero after 5 minutes (cold starts), no data deletion ([Neon pricing](https://neon.com/pricing)).
- **Firebase Spark**: Firestore 1 GiB; Cloud Storage and phone auth show "Not applicable" on Spark, i.e. Blaze (card on file) is needed; SQL Connect / Cloud SQL is a 3-month trial ([Firebase pricing](https://firebase.google.com/pricing)).
- **AWS**: new accounts get up to $100 credits at signup plus up to $100 more, and a Free plan covering RDS `db.t3/t4g.micro` for up to 6 months ([RDS free](https://aws.amazon.com/rds/free/)). Cognito: 10,000 MAU free, not expiring ([Cognito pricing](https://aws.amazon.com/cognito/pricing/)). No pausing, but costs start after credits/6 months.

### 4. Phone auth (OTP) in India

All Indian SMS must go through TRAI DLT registration (entity, sender header, template), whichever platform is used. Supabase's phone docs note TRAI DLT as a country regulation ([phone login](https://supabase.com/docs/guides/auth/phone-login)).

- **Supabase**: built-in providers are Twilio, MessageBird, Vonage and TextLocal; WhatsApp OTP via Twilio. The Send SMS hook lets you deliver OTPs through any provider, and the docs name "Msg91 for India" as an example ([Send SMS hook](https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook)). Custom SMS via auth hooks is included on Free ([pricing](https://supabase.com/pricing)). Phone MFA is a paid add-on ($75/month) but MVP needs OTP login, not MFA.
- **Cognito**: SMS via Amazon SNS, billed separately ([Cognito pricing](https://aws.amazon.com/cognito/pricing/)); India sends need DLT entity and template IDs, and new accounts start in the SNS SMS sandbox (not re-verified on a page here).
- **Firebase**: phone auth only on Blaze, billed per SMS ([Firebase pricing](https://firebase.google.com/pricing)).
- **Clerk**: supports SMS, but identities sit in the US (see above).

For the MVP (not open to real patients), email OTP or magic link avoids DLT entirely; add phone OTP via MSG91 + Send SMS hook before go-live.

### 5. DPDP posture

- The DPDP Rules were notified on 13 November 2025 with an 18-month phase-in to about 13 May 2027 ([Hogan Lovells](https://www.hoganlovells.com/en/publications/indias-digital-personal-data-protection-act-2023-brought-into-force-), [SFLC.in](https://sflc.in/dpdp-rules-2025-significant-data-fiduciaries-and-data-transfers/)). They do not impose blanket localisation: cross-border transfers are allowed subject to Government restrictions, with tighter controls possible for Significant Data Fiduciaries (secondary legal summaries; the gazette text was not checked here). The "India only" rule is therefore MediSynth's own given (health data, future SDF risk, user trust), not a strict legal requirement today.
- No platform makes the app DPDP compliant on its own; consent records, purpose limitation, audit log and erasure are app-level work in any option. Supabase says the same about GDPR: region choice is a location control, not compliance ([Supabase GDPR](https://supabase.com/docs/guides/security/gdpr-compliance.md)).
- Supabase offers a DPA and a published subprocessor list ([subprocessors](https://supabase.com/legal/customer-resources/subprocessor-list)). AWS offers the same and has the strongest in-country story. Clerk and Firebase Auth put identities outside India.

### 6. Lock-in

- **Supabase**: the database is standard Postgres (`pg_dump` out any time; pgvector available). The open-source stack can be self-hosted with Docker, minus branching, managed backups/PITR, advanced metrics and the Management API ([self-hosting](https://supabase.com/docs/guides/self-hosting)). Lock-in points: `auth.users` and password hashes, Storage's API, and policies that call `auth.uid()`. Keeping all access in FastAPI (no supabase-js data calls from the browser) and keeping a thin `app.current_user_id()` helper around `auth.uid()` keeps a later move to RDS/self-hosted cheap.
- **AWS**: RDS is plain Postgres; Cognito user export does not include passwords, so migrating off means password resets (phone OTP users are unaffected).
- **Firebase**: highest lock-in; Firestore's document model and rules do not port to Postgres.

## Recommendation

**Keep Supabase, Mumbai (`ap-south-1`), as the database, auth and storage platform.** It is the only option where all three components are India-resident in one free product, and its RLS model (`auth.uid()` from `request.jwt.claim*` settings, `authenticated` role) is exactly the README's RLS-as-user pattern from FastAPI.

Rejected: Neon, Clerk and R2 (no India region); Firebase (Auth not regional, no Postgres RLS, Blaze needed for Storage and phone auth). Fallback: **AWS RDS + Cognito + S3 in Mumbai**, fully resident and fundable with credits, but more assembly (auth helpers, signed URLs, SNS DLT setup) for a 4-person team. Self-hosting only if credits vanish.

Conditions attached to the choice:

1. Run every user request through FastAPI as `authenticated` with verified claims; the backend DB role has no `BYPASSRLS`. Verify JWTs via JWKS (asymmetric keys).
2. Keep report files in private buckets, signed URLs only; keep PII out of logs (Supabase logs live in the EU).
3. Prevent free-tier pausing with a scheduled ping, and budget Supabase Pro ($25/month) for the submission and demo month.
4. Watch the 1 GB file and 500 MB DB limits; compress uploads.
5. Use email OTP for the MVP; add phone OTP through the Send SMS hook with an Indian DLT-registered provider (MSG91) before real patients.
6. Avoid browser-side supabase-js data access so the data layer stays portable to RDS or self-hosted Postgres.

## Open points

- Supabase Storage CDN caching for private, signed-URL objects: confirm whether it can be disabled or is limited to public buckets.
- DPDP Rule 13/15 text from the gazette, if the team wants a legal citation for "India only".
- AWS SNS India DLT and SMS sandbox details, if the AWS fallback is ever taken.
