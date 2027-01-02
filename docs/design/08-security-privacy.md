# CoUSJ design, section 08: security and privacy

**Status:** design v1, Sun 27 Sep 2026, written before any code (APP-CONCEPT v2 §5, step 0).
**Precedence:** the brief (`00-brief-verbatim.md`) and its addendum (`00-brief-addendum-2026-10-07.md`, added Wed 7 Oct 2026) > `APP-CONCEPT.md` v2 > this section > `research/05`, `03`, `04`, `08`–`12`, `07` and `PLAN.md` v4. PLAN's week and hour structure is superseded: this section is organised by build step, not by date.
**Campus update (Fri 2 Oct 2026, S0-18 to S0-33):** v1 covers every USJ campus (the member's area ↔ one USJ campus, both directions; S0-30), so the scope, the live-location stop rules, the late-arrival row, the fraud rows and the threat entries that named CST now say "the trip's campus"; no member role is shown to anyone in the app and the role is kept, if at all, for console statistics only (S0-19; the `app_badge` claim is dropped; OQ-S12, OQ-S13); faculty is optional and member-entered, never on cards (S0-20); the brief's role-based access is met by `moderator` and `admin` (BR-02.2); the privacy texts name every campus; a carpool-not-taxi note (S0-33, Law 243/2012) is added as §11.1 and abuse case AC-29.
**Alignment with 02 and 06 (Fri 2 Oct 2026, after the campus update):** staff see the member role only as counts through `admin_stats()`, never on one member's console page (02 §6.1.1, 06 AC-20; §6.1, §6.3 and the §20.4 `profiles` row, OQ-S12); OQ-S12 and OQ-S13 now record that 02 already removed `badge` from the `profiles` grant and dropped faculty and badge from `onboarded_at`.
**Identity rules, Fri 2 Oct 2026 (S0-34..S0-37):** "USJ verified" on every member is retired: members see the earned **"✓ Verified"** mark (a first completed trip with nothing bad since, S0-35) only as the derived boolean `verified`, which reveals no history (a lost mark is the same `false` as never earned), and USJ membership is the plain line "Signed in with a USJ account" (BR-02.2, BR-05.2, BR-F5, AC-07, §4.1 PostgREST row, §6.1, the §6.3 `profiles`, `reliability_events` and `moderation_actions` rows, V-2, V-3, §13.2, §20.2 Art. 86, §20.4, §20.8 `onboarding.privacy_summary`, §20.13, §23 P2, PT-BOPLA-01..05); a DPIA-style note on the mark (§20.12) and residual risk RR-9 (§4.3); the member role is stored for console totals only, never per member and never to members, so OQ-S12 is settled (S0-37; A4, §4.1 Auth row, §5.2, §6.1, §20.2 Art. 89, §20.4, `onboarding.idp_data`); faculty only on the person card (S0-36 confirms BR-05.2); full names in ride contexts, "Maya K." on map chips and the stop list (S0-34, display only, BR-05.2); new open questions OQ-S14 (a lost mark next to an unchanged no-show count) and OQ-S15 (the mark lapses with the 12-month pseudonymisation). Cross-check of the same day: BR-05.2, §6.1, §20.12 and New names cite 03 DL-19 and 02 §5.5's helpers, and a driven trip counts only with at least one `completed` booking (§6.1, §20.12); §7.1's personas mirror 02 §12.1's new fixtures (T0, T3, T4, B3, B4, RE1, MA1); OQ-S14 and OQ-S15 point to 07 OQ-UI-17 and to 03 DL-19 (h).
**Verified as a milestone, Fri 2 Oct 2026 (S0-38):** the student clarified S0-35: "✓ Verified" is a milestone, like Instagram's check, not a score. It shows once a member has completed one ride, or one drive in which at least one passenger rode, and it stays for good: no-shows, late cancellations, reports and sanctions never remove it; before the first completed trip nothing shows. It is stored once, as a timestamp set by the first qualifying completion and never cleared (02's `profiles.verified_at`, outside the `authenticated` column grant; 02 owns the name), so it survives the 12-month pseudonymisation; members still receive only the boolean `verified`, staff the date (06 `admin_get_user`, `verified_on`). Updated in place: BR-05.2, BR-F5, the §4.1 PostgREST row, §6.1, the §6.3 `profiles`, `moderation_actions` and `reliability_events` rows, V-2, V-3, the §7.1 personas (U-PAST and U-SUS keep the mark; U-REQ is the member without it), §13.2, §20.2 Art. 86, §20.4 (a stored entry, kept until account deletion, not pseudonymised), §20.8 `onboarding.privacy_summary`, §20.12, §20.13 item 5, §23 P2, PT-BOPLA-01..05 and New names; RR-9 is retired and OQ-S14 and OQ-S15 are withdrawn. The identity-rules line above stays as the record of S0-35.
**Addendum, Wed 7 Oct 2026 (ADD-AUTH, ADD-TECH, ADD-SEC, ADD-DOC):** USJ's further instructions (`00-brief-addendum-2026-10-07.md`) rank with the brief (Precedence). **Traceability:** §2.1 gains ADD-AUTH, ADD-TECH, ADD-SEC (sub-rows ADD-SEC-IP, ADD-SEC-WAF, ADD-SEC-DP) and ADD-DOC; the tag ADD-SEC-RECON marks the reconciliation with 01 and 06 (not a requirement row). **Identity:** one Keycloak provider type, GoTrue's built-in `keycloak`, with flat userinfo claims (§5.1, §5.2, S-AUTH-1 (a), T-HOOK-BUC-10/11); no `offline_access`, provider tokens discarded (BR-04.4, §5.2, §5.4, §5.7, T-AUTH-UNIT-02); consent is STI's call (§5.2); a client-ID-change row and the stub RB-AUTH-RELINK (§5.6); one step-up rule (§5.9); the first admin by `tid` + `oid` (§6.1). **Technologies:** BR-C2 lists the free proprietary services with exit paths (01 §3.1); §18.1's licence gate becomes an allow-list. **Edge and WAF:** the client-IP rule (§14.1), shared addresses (§14.2), PT-RATE-05/06 (§14.3); **§16.6 WAF compatibility**, with USJ's other security mechanisms; the WAF lane (§18.1); Annexes I and J (§24); PT-WAF-01..06 (§25). USJ's WAF being F5 is inferred, not confirmed. **Data protection:** the DPO and RSSI (§20.1), the Law 81 re-check (§20.2), new §20.14 (USJ's 2022 and 2023 policies), DPO approval of processors (§20.6), WAF-log rows (§19.1, §20.4), PT-LOG-01, dossier chapter 6. **Reconciled (ADD-SEC-RECON):** IP masking and log retention (§19.1), the console CSP (§16.3), no public OSRM (BR-03.3, §16.1), self-hosted staging tiles (§3.1, §20.6), the photo upload (§6.9), one ZAP cadence (§18.1), the edge rate-limit mechanism (§14.1). **Documents:** the SD's French « Synthèse » (§24).
**Live location in the core, Thu 8 Oct 2026 (S0-58):** the student moved the driver's live location from extra 2 into the core app (v1). The driver's position is shared with the trip's booked passengers from Start trip until the trip ends, and accepting the `live_location` consent is a **condition of offering rides** in both directions: withdrawing it blocks future publishes, and a published trip not yet started asks again at Start trip. There is no Stop or Pause button during a trip; sharing ends only by the stop rules (§8 L-5). A driver who never taps Start trip, refuses the OS permission or loses signal still drives, with no penalty: only the arrival promise counts. Positions are still never stored, and passengers still never share theirs (L-10). Arrival detection at the campus geofence and the late-arrival marks are core too (B38c); the refunds stay with the wallet (X6), and extra 2 keeps only the traffic provider. `features.live_location` stays as the core privacy kill switch, ON from B38a. Legal basis: necessary to run the trip the driver offers, acknowledged in `consents`, with a DPIA note for the DPO (§20.12; the sign-off requested in parallel, as for index OQ-ST-30); index OQ-EB-12 is rewritten to "any ride, as a condition of driving" (fallback: if USJ refuses, sharing becomes optional again). Updated in place: BR-07.1, BR-07.2, BR-07.3, §3.1, A2, AC-09, §5.10, §6.8, §8 (heading, intro, L-1, L-4, L-5, §8.2), §12.4, §14.2, §16.2, §18.3, §19.2, §20.2 Art. 88, §20.3, §20.4, §20.6, §20.8 (`privacy@v2`, `live_location@v2`), §20.9, §20.12 (a new DPIA note), §20.13, §21, §23 (a new row P2 live; X2 is now the traffic provider), §24 chapter 10, §25.4 (PT-LIVE, PT-ARR, PT-WAF-05) and New names. Earlier dated lines are left as written.
**Scope:** every security and privacy control of v1 (the member's area ↔ any active USJ campus, in both directions; English only; all USJ members 18+), the threat model, the test strategy that proves the controls, the privacy compliance design, and the outline of the Security & Privacy dossier and the self-pentest.
**Names:** tables follow the shared naming list; the data-model section owns final table and column names, the domain-logic section (`03-domain-logic.md`) owns RPC names, states and the error model. This section reuses the names already fixed there (`private.*` helpers, the `svc` schema, `idempotency_keys`, `disputes`, the `PTxxx` error model). Anything new is listed at the end under **New names proposed** (marked "(new)" where first used).
**Evidence tags:** **[V]** verified at the cited source (URL in §26 Sources or inline), **[I]** inferred or design reasoning, **[U]** unknown: a spike or an entry under **Open questions**.

---

## 0. Reading guide and design principles

### 0.1 How to use this file
- §1 fixes the standards and the target levels. §2 is the traceability matrix: every security and privacy line of the brief, the control, where it lives, how it is tested and the evidence file. **The dossier's compliance chapter is generated from §2.**
- §3–§4 are the context and the threat model (STRIDE per component, then the carpool-specific abuse cases of APP-CONCEPT v2).
- §5–§7 are the binding rules for identity, authorization and the RLS test harness. §8–§13 apply them to the risky features (live location, pins and invites, wallet, pricing, penalties, moderation).
- §14–§19 are the cross-cutting controls (rate limits, validation, transport and device, secrets, supply chain, logging). §20–§22 are privacy, store policies and the fictitious-data rule.
- §23 says which controls each build step must ship and prove. §24 is the dossier outline, §25 the self-pentest plan.

### 0.2 Principles (every PR is reviewed against these)
| # | Principle | Consequence |
|---|---|---|
| P-1 | **The server decides.** The client is untrusted | Every rule is enforced in Postgres (RLS, `SECURITY DEFINER` RPCs, constraints) or an Edge Function. A modified app or a raw HTTP client gains nothing the UI would not allow |
| P-2 | **Deny by default** | RLS on every table, no `anon` grants, no direct client writes on state tables, `EXECUTE` revoked from `public` and `anon` |
| P-3 | **Open inside USJ, never enumerable** | Routes and stops are visible to signed-in members (APP-CONCEPT §2) but only through scoped, rate-limited search RPCs; no table, list or directory can be browsed |
| P-4 | **Collect less, keep less** | No phone, no date of birth, no documents, no positions stored; every column has a purpose and a retention in `data-inventory.yaml`, checked in CI |
| P-5 | **Every privileged act leaves a trace** | Moderation, admin, money, role, consent, export and deletion actions write an append-only `audit_log` row with a reason |
| P-6 | **Fail closed** | A hook, RPC, webhook or job that errors denies; nothing half-applies (one transaction per state change) |
| P-7 | **Tests first, as the gate** | The persona × table × operation matrix, the hook fixtures and the wallet invariants are written before the feature and block the PR |
| P-8 | **Fictitious data only** | No real USJ account, person, plate, phone or money in any environment we run |

---

## 1. Standards and target levels

### 1.1 Targets
| Standard | Version | Target | Notes |
|---|---|---|---|
| OWASP Top 10 | **2025** [V] | Every category mapped to controls (§1.2) | The brief names "OWASP Top 10"; the 2025 edition is current and folds SSRF into A01 [V] |
| OWASP API Security Top 10 | **2023** [V] | Every item mapped (§1.3) | The API is PostgREST + RPCs + Edge Functions + Realtime |
| OWASP ASVS | **5.0.0** (May 2025) [V] | **L1 in full**, **L2 for V6 Authentication, V7 Session Management, V8 Authorization, V10 OAuth/OIDC**, plus the L2 items of V2 (2.3.3, 2.3.4, 2.4.1), V14 and V16 listed in §1.4, and five L3 items: 2.3.5, 8.3.2, 14.2.6, 14.2.7, 14.2.8 | V17 WebRTC and V4.3 GraphQL are N/A (no calls, `pg_graphql` disabled). ASVS covers the API and the console, not the app [V, 05 §1.4] |
| OWASP MASVS | **2.1.0** (latest release, 18 Jan 2024) [V] | **MAS-L1** for the app; tests from MASTG | Excluded with written justification: MASVS-RESILIENCE (MAS-R) and NETWORK-2 (certificate pinning, an L2 control) (§16.4) |
| OWASP Mobile Top 10 | 2024 [V-s, 05 §1.5] | Cross-referenced in the dossier only | M7 maps to MAS-R, excluded |

### 1.2 OWASP Top 10:2025 → controls
| Code | Category | Main controls (section) |
|---|---|---|
| A01 | Broken Access Control (incl. SSRF) | RLS everywhere, RPC-only writes, persona matrix in CI (§6–§7); private Realtime topics and buckets (§6.8–§6.9); outbound allowlist, no user-supplied URLs (§15.5) |
| A02 | Security Misconfiguration | SSO-only Auth config with a CI config check (§5.3); exposed schema = `public` only; `pg_graphql` off; console headers and CSP (§16.3); Splinter lints at 0 ERROR (§18.3) |
| A03 | Software Supply Chain Failures | SHA-pinned Actions, lockfiles, `pnpm install --frozen-lockfile`, release-age delay, Dependabot cooldown, osv-scanner, SBOM, zizmor, Trivy pinned to a safe SHA (§18) |
| A04 | Cryptographic Failures | TLS 1.2+ everywhere, HSTS, no cleartext in the app, LargeSecureStore for tokens, platform crypto only (§16) |
| A05 | Injection | Parameterised PostgREST calls and static SQL, no string-built filters, zod + DB constraints, React/RN escaping, CSP (§15) |
| A06 | Insecure Design | Threat model and abuse cases (§4); seat and wallet locking, idempotency, business limits (§10, §14); open-visibility guard rails (§6.5) |
| A07 | Authentication Failures | Entra single-tenant + hooks re-checking `tid`/`oid`/`acct`, PKCE in the system browser, no other sign-in path, identity-link guard (§5) |
| A08 | Software or Data Integrity Failures | Signed-webhook verification with replay protection, append-only hash-chained ledger and audit log, no OTA updates in production, protected release workflow (§10, §13, §16.5, §18) |
| A09 | Security Logging & Alerting Failures | Own append-only `audit_log` (platform logs are short-lived on Supabase Free [V, 05 V.1 #2]); security events list; the console security page (§19) |
| A10 | Mishandling of Exceptional Conditions | Fail-closed hooks and RPCs, one transaction per state change, generic errors with a request id, job re-checks after lock (§6.2, §15.6) |

### 1.3 OWASP API Security Top 10 (2023) → controls
| Item | Controls |
|---|---|
| API1 BOLA | Relationship-anchored RLS; RPCs derive the caller from `auth.uid()`; matrix rows for every table (§6.3, §7) |
| API2 Broken Authentication | §5 (SSO only, hooks, PKCE, session rules, step-up) |
| API3 BOPLA | No direct writes; column-restricted reads (the plate); minimal RPC outputs; `select=*` returns only permitted columns (§6.2, §6.3) |
| API4 Unrestricted Resource Consumption | Per-user and per-IP limits, result caps (≤ 20 per search), PostgREST `max-rows`, OSRM and traffic-API call budgets (§14) |
| API5 BFLA | Role checks at the top of every privileged RPC, live `user_roles` lookup, console on its own origin, `EXECUTE` revoked (§6.2, §13) |
| API6 Sensitive Business Flows | Limits on requests, invites, pins, messages, searches, disputes; seat and money flows locked and idempotent (§9, §10, §14) |
| API7 SSRF | No user-supplied URL is ever fetched; outbound allowlist for Edge Functions (§15.5) |
| API8 Security Misconfiguration | Config check, Splinter lints, headers, OpenAPI disabled in production (§5.3, §16.3, §18) |
| API9 Improper Inventory Management | `rpc-matrix.yaml` lists every exposed function; a CI check fails on an unlisted one; API docs not exposed in production (ASVS 13.4.5) (§7.5) |
| API10 Unsafe Consumption of APIs | zod validation and timeouts on OSRM, traffic API, IPT fuel page and MockWallet responses; provider data never trusted for authorization (§11, §15.5) |

### 1.4 ASVS 5.0 requirement IDs used (all [V] from the 5.0 chapter files)
| Chapter | IDs and where they are met |
|---|---|
| V2 Validation & Business Logic | 2.1.1, 2.2.1, 2.2.2 (§15); 2.3.1 sequential flows (state machines in `03-domain-logic.md` §3); **2.3.3** transactions, **2.3.4** locking against double-booking (§10.4); **2.4.1** anti-automation (§14); **2.3.5 (L3)** multi-user approval for wallet adjustments above a threshold (§10.8) *(status Fri 1 Jan 2027: not met. Neither these adjustments nor their second approval is built. No staff action that affects held test money needs a second person: for example, one admin can turn paid rides off, which returns every held share)* |
| V3 Web Frontend (console) | 3.4.1–3.4.6 headers, CSP, `frame-ancestors` (§16.3) |
| V4 API & Web Service | 4.1.1 content types; **4.4.1** WSS only (§16.1) |
| V6 Authentication (L2) | 6.1.1, 6.3.1 (rate limits documented, §14); 6.3.2 no default accounts (Keycloak and console bootstrap, §5.1); 6.3.3 MFA delegated to USJ's Entra policy [U]; **6.3.4** one control set on every pathway (§5.6); **6.8.1** `tid`+`oid` namespace (§5.2); **6.8.2** signature validation by Supabase Auth; 6.8.4 assume minimum strength (§5.9) |
| V7 Session Management (L2) | 7.1.1 documented lifetimes (§5.8); 7.2.1, 7.2.4; **7.3.1/7.3.2** inactivity and absolute limits (§5.8); **7.4.1, 7.4.2** terminated sessions unusable, all sessions end on disable or delete (§5.8, §20.11); 7.4.3/7.4.5 admin session revocation; 7.5.1 re-authentication before sensitive changes (§5.9) |
| V8 Authorization (L2) | **8.1.1, 8.1.2** documented rules incl. field level (§6.3); **8.2.1, 8.2.2, 8.2.3** function, object and field level (§6, §7); **8.3.1** trusted layer; **8.3.2 (L3)** privileges looked up live (§6.2); 8.4.2 (L3) partial: console on SSO + step-up (§13.1) |
| V10 OAuth & OIDC (L2) | **10.1.1** tokens only to components that need them (§5.7); **10.2.1** PKCE (§5.4); 10.2.2 mix-up defence *(status corrected Fri 1 Jan 2027, was "N/A, one authorization server per environment": one provider is configured today, but staging is designed to enable two (§5.1), and no project test or issuer check shows the defence)*; 10.2.3 (L3) minimal scopes (§5.2); **10.5.1–10.5.4** nonce, non-reassignable `oid`, issuer and audience checks (§5.5, §5.6) |
| V12 Secure Communication | 12.1.1 TLS 1.2/1.3; 12.2.1, 12.2.2; 12.3.1 (§16.1) |
| V13 Configuration | 13.2.4/13.2.5 outbound allowlist (§15.5); 13.3.1 secrets outside code (§17); 13.4.1, 13.4.2, 13.4.5 (§16, §18) |
| V14 Data Protection | 14.1.1/14.1.2 classification (§20.4); **14.2.1** nothing sensitive in URLs; 14.2.3 no trackers; **14.2.6 (L3)** minimum data, masked plate; **14.2.7 (L3)** automatic retention deletion; **14.2.8 (L3)** photo metadata stripped; 14.3.1 console clears data on logout (§20, §16) |
| V15 Secure Coding & Architecture | 15.1.1/15.2.1 remediation timeframes (§18.4); 15.1.2 SBOM; 15.2.3 no test code in production (§5.1, §22); 15.3.1 minimal fields; 15.3.3 mass assignment (§6.2) |
| V16 Logging & Error Handling | 16.1.1 log inventory (§19.1); 16.2.5 masking; 16.3.1–16.3.3 auth, authorization and security events (§19.3); 16.4.1–16.4.2 encoding and protection; 16.5.1 generic errors; 16.5.3 fail closed |

### 1.5 MASVS 2.1 → controls (MAS-L1)
| Control | Our control | Verified by |
|---|---|---|
| STORAGE-1 | Session in LargeSecureStore (AES key in Keychain/Keystore, ciphertext in AsyncStorage) [V]; no PII cached in plain files; offline trip card (extra 7) stored the same way and deleted after the trip | MobSF, emulator filesystem inspection (PT-MOB-03) |
| STORAGE-2 | No PII or tokens in logs; generic lock-screen push text; Android Auto Backup excludes SecureStore [V, 05 V.1 #26]; no clipboard copy of tokens | `adb logcat` grep (PT-MOB-05), lock-screen screenshot (PT-PRIV-05) |
| CRYPTO-1/2 | Platform crypto only; no app-held secret; publishable key only in the bundle | Bundle grep (PT-MOB-02) |
| AUTH-1 | OIDC code flow + PKCE in the system browser; every authorization decision server-side | PT-AUTH-04, matrix tests |
| AUTH-2 | Not used (no local biometric gate in v1) | N/A, stated |
| AUTH-3 | Step-up re-SSO before deletion, withdrawal and admin high-risk actions (§5.9) | PT-SESS-05 |
| NETWORK-1 | TLS only; Android cleartext off; iOS ATS with no exceptions | MobSF, testssl (PT-NET-01) |
| NETWORK-2 | **Deferred** with justification (§16.4) | Dossier §7 |
| PLATFORM-1 | Deep links validated (UUID + authorization on fetch); only the launcher and the auth-callback / trip links exported | MobSF, `adb shell am start` fuzz (PT-DL-01) |
| PLATFORM-2 | No WebView for login, payment pages or user content | MobSF, Semgrep rule `no-webview` |
| PLATFORM-3 | No plate until acceptance (X1-2), generic notifications, no phone shown anywhere | UI tests |
| CODE-1 | The app's minimums: Android 8.0 (API 26, section 05 §1.2) and iOS 16.4; Expo SDK 57's own floors are Android 7 and iOS 16.4 [V, 04 V] | Build config |
| CODE-2 | Server-side minimum app version (`app_settings['app.min_version']`, checked at start; below it the app shows "Update required") [I] | Unit test |
| CODE-3 | SCA in CI (§18) | Reports |
| CODE-4 | zod on every input and on every server response the app parses; DB constraints | Unit and pgTAP tests |
| PRIVACY-1 | When-In-Use location only, just in time; no contacts, photo-library-wide or background permission; the app works with location denied | Manifest/plist check in CI, Maestro "location denied" flow |
| PRIVACY-2 | No trackers, no ad ID; names only in ride contexts; no directory | MobSF tracker section, matrix tests |
| PRIVACY-3 | Just-in-time explainers, privacy notice, store labels (§20.8, §21) | Dossier annex |
| PRIVACY-4 | Privacy centre: consents, export, deletion (§20.9–§20.11) | PT-PRIV-01..04 |

---

## 2. Brief → control traceability matrix

The brief's security section is quoted in French (it is the source of truth); the controls are in English. "Where" uses the repo layout of PLAN §4.4 (`apps/`, `packages/`, `supabase/`, `infra/`, `security/`, `docs/`). Test IDs: `PT-*` are the self-pentest cases (§25), `T-*` are automated tests (pgTAP under `supabase/tests/`, unit tests under each package, Maestro flows under `e2e/maestro/`). Evidence lands in `security/reports/<YYYY-MM-DD>/` (scans) and `evidence/pentest/` (manual cases).

### 2.1 The "Exigences de Sécurité et de Protection des Données" lines

| ID | Brief line | Control | Where implemented | How tested | Evidence |
|---|---|---|---|---|---|
| BR-01.1 | « Authentification obligatoire via le compte institutionnel USJ (SSO) » | SSO is the only way in: one OIDC provider per environment (Entra in production); e-mail, phone, magic link, anonymous sign-in and manual identity linking disabled | `supabase/config.toml`, `infra/compose/.env.example` (`GOTRUE_*`), `security/config-check.ts` | T-CONF-01 (config check fails on any other provider); PT-AUTH-01 (sign-up API with an e-mail → 4xx); PT-AUTH-02 (anonymous sign-in → error) | `config-check.json`, `evidence/pentest/auth.txt` |
| BR-01.2 | same | Membership gate at account creation: Before User Created hook rejects a foreign `tid`, a guest (`acct=1`), a missing `oid`, a non-allow-listed domain, an unverified domain (`xms_edov`), a banned subject | `supabase/migrations/*_auth_hooks.sql`: `private.hook_before_user_created` | T-HOOK-BUC-01..09 (pgTAP fixtures, §5.5); PT-AUTH-03 | `pgtap.txt` |
| BR-01.3 | same | Re-check at every token issue and refresh: Custom Access Token hook (one identity per user, `tid`/`oid` match, account status, session age ≤ 30 days) | same file: `private.hook_custom_access_token` | T-HOOK-CAT-01..08; PT-SESS-04 | `pgtap.txt` |
| BR-01.4 | same | Native OAuth best practice: system browser, PKCE, exact redirect allowlist, no WebView login (RFC 8252) | `apps/mobile/src/auth/`, `supabase/config.toml [auth] additional_redirect_urls` | T-AUTH-UNIT-01 (`flowType: 'pkce'`); MobSF; PT-AUTH-04 | `mobsf-apk.pdf`, `auth.txt` |
| BR-01.5 | same | Identity keyed on `tid`+`oid`; authorization never reads e-mail, UPN, domain or `user_metadata` | `identity_links` (new), all policies | Semgrep rule `authz-no-email-metadata`; Splinter lint 0015 = 0; T-RLS-META-01 (editing `user_metadata` changes nothing) | `semgrep.sarif`, `splinter.json` |
| BR-01.6 | same | Session rules: 1 h access token, refresh rotation, 30-day absolute session, sessions ended on suspension, ban and deletion | Auth config, CAT hook, `request_account_deletion()`, `svc.delete_account` | PT-SESS-01..04 | `auth.txt` |
| BR-02.1 | « Accès réservé à la communauté USJ… » | No anonymous data access: `anon` has no grants on app objects; RLS on 100 % of tables; only `public` (and `svc` for the service key) exposed; `pg_graphql` disabled | migrations, `supabase/config.toml [api] schemas` | T-SEC-RLS-ALL (every table has RLS on); Splinter 0 ERROR; PT-AUTHZ-01 (anon on every REST path) | `pgtap.txt`, `splinter.json` |
| BR-02.2 | « … et contrôle des droits d'accès selon les rôles » | Met through the two staff roles (APP-CONCEPT §2 Roles, S0-19): every member has the same rights and no member role is shown (students, teachers and PSG appear the same way; the only mark is the earned "Verified", which grants nothing, S0-35); privileges (`moderator`, `admin`) only in `user_roles`, looked up live, changed only by `admin_grant_role` / `admin_revoke_role` (admin, step-up, audited) | `user_roles`, `private.has_role`, `public.admin_grant_role` / `admin_revoke_role` | Matrix rows for `user_roles`; PT-BFLA-01 (self-escalation) | `rls-matrix.html` |
| BR-02.3 | same | Object-level authorization anchored on `auth.uid()` relationships (driver of, passenger of, participant of, owner of) | RLS policies, `private.*` helpers | Persona matrix (§7): 13 personas × every table × select/insert/update/delete | `rls-matrix.html` |
| BR-02.4 | same | Property level: no direct client `INSERT/UPDATE/DELETE` on any table; RPC-only transitions; column-restricted reads (plate) | `revoke` statements per migration | T-SEC-GRANTS (no write grant to `authenticated` on app tables); PT-BOPLA-01..05 | `pgtap.txt` |
| BR-02.5 | same | Function level: every privileged RPC checks the role first; `EXECUTE` revoked from `public, anon`; service RPCs in `svc` with usage for `service_role` only | migrations; `security/rpc-matrix.yaml` | T-SEC-1..4 of `03-domain-logic.md` §1.1; T-RPC-MATRIX; Splinter 0028/0029; PT-BFLA-02 | `pgtap.txt` |
| BR-02.6 | same | Suspension and ban enforced server-side (hook claim + `private.assert_active_member`) | `03-domain-logic.md` §1.2 helpers | T-MOD-01..06 | `pgtap.txt` |
| BR-03.1 | « Chiffrement des communications entre l'application et les serveurs (HTTPS/TLS) » | TLS 1.2/1.3 only (Mozilla "intermediate") on every public host; HSTS on the console and API hosts | `infra/compose/Caddyfile` (staging and production both self-hosted, section 01 AR-1) | testssl.sh grade A (PT-NET-01) | `testssl.html` |
| BR-03.2 | same | App refuses cleartext: Android `usesCleartextTraffic=false`, iOS ATS without exceptions; CI fails on an `http://` literal outside tests | `apps/mobile/app.config.ts`, CI grep | MobSF network section; T-CI-HTTP | `mobsf-apk.pdf` |
| BR-03.3 | same | Realtime over WSS only; server-to-server calls over HTTPS (Edge → traffic API, MockWallet, Expo Push; Edge → OSRM stays on the private Docker network and OSRM is never public, 01 AR-6 and §4 row 17; amended Wed 7 Oct 2026, ADD-SEC-RECON) | Edge Functions config | Code review; ZAP | `zap-*.html` |
| BR-03.4 | same | Nothing sensitive in URLs: tokens in headers, RPCs by POST, access logs without query strings | Caddy log format; PostgREST usage | PT-LOG-01 (grep logs after a golden-path run) | `log-grep.txt` |
| BR-04.1 | « Protection des données personnelles et limitation de la collecte aux informations strictement nécessaires » | Data inventory per column (purpose, basis, visibility, retention) with a CI schema-vs-inventory check | `docs/data-inventory.yaml`, `security/inventory-check.ts` | T-INV-01 (fails if a column is missing) | CI log |
| BR-04.2 | same | "Not collected" list enforced: no phone, date of birth, ID or licence documents, gender, contacts, background location, ad ID (§20.5) | schema; app permissions | T-INV-02 (forbidden column names); manifest/plist check | CI log |
| BR-04.3 | same | No third-party analytics, ads or trackers; crash reports only to self-hosted GlitchTip with PII scrubbing | `apps/mobile/package.json`, dependency allowlist | MobSF tracker list; T-DEP-01 (denylist of SDKs) | `mobsf-apk.pdf` |
| BR-04.4 | same | Minimal IdP scopes `openid profile email` (no `offline_access`; amended Wed 7 Oct 2026, ADD-AUTH); no Microsoft Graph API permission; the provider tokens discarded after the code exchange (§5.7) | Entra app registration (STI), Auth config | Registration export in the DG; T-AUTH-UNIT-02 | `docs/dg/entra.md` |
| BR-04.5 | same | Automatic retention (pg_cron) per §20.7 | `private.job_retention_*` | T-RET-01..10 (back-dated fixtures, clock parameter) | `pgtap.txt` |
| BR-05.1 | « Les informations sensibles (adresses, identifiants, données de trajet, historique des échanges) doivent être protégées contre tout accès non autorisé » | **Addresses (pins, stops):** visible only to signed-in members, only through scoped, rate-limited search RPCs; no direct table read by non-participants; stop names only after acceptance; blocks hide both ways; past trips invisible to non-participants; exact coordinates coarsened 30 days after the trip | `public.search_trips`, `public.search_passenger_requests`, RLS on `trips`, `trip_stops`, `passenger_requests` | PT-VIS-01..07; matrix rows | `evidence/pentest/visibility.txt` |
| BR-05.2 | same | **Identifiers:** `tid`, `oid`, e-mail never returned to another user; profiles show the full name (shortened to "Maya K." on map chips and the stop list, S0-34) and the earned "Verified" mark (and from extra 1 photo, car) only in a ride context; the mark reaches members only as the boolean `verified`, which reveals no history: no date and no event; it is a milestone kept for good, so its absence means only "no completed trip yet" (S0-35, S0-38, §20.12); faculty only if the member added it, and only on the person card (S0-20, S0-36); the member role never (S0-19, S0-37) | `identity_links` in `private`; `private.in_ride_context`; the stored Verified milestone (03 DL-19; 02 §5.5 `profiles.verified_at`, not granted to `authenticated`) | PT-BOPLA-03 (no identifier in any response of the golden path; `verified` is the only Verified field a member receives) | `response-grep.txt` |
| BR-05.3 | same | **Trip data:** participants-only reads of bookings, requests, stops with names; the weekly rule (`trip_series`) readable by its driver and standing passengers only (*amended Wed 23 Dec 2026, S0-58: the table; the weekdays of a trip's own active series also travel on that trip's page and search row, `series_weekdays`*) | RLS | Matrix rows | `rls-matrix.html` |
| BR-05.4 | same | **Message history:** participants only; moderators read a frozen `reports.evidence` snapshot, and the thread attached to a report only through `admin_get_report_conversation` (reason, audit; B40), never the table itself; no body in push, Realtime payloads or logs; read-only at trip + 24 h (a week since S0-126, as built in B35), deleted at trip + 30 days unless under report | RLS on `messages`; `private.job_retention_chat` | PT-BOLA-05..06, PT-LOG-01, T-RET-01 | `pgtap.txt`, `log-grep.txt` |
| BR-05.5 | same | **Live positions** never stored: client Broadcast on a private per-session topic; admins have no access (§8) | Realtime policies, `live_sessions` | PT-LIVE-01..06; T-LIVE-SCHEMA (no coordinate column) | `pgtap.txt` |
| BR-05.6 | same | Device storage: LargeSecureStore, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, backup exclusion, caches cleared at logout | `apps/mobile/src/auth/storage.ts` | PT-MOB-03/04 | `mobsf-apk.pdf` |
| BR-05.7 | same | At rest: provider disk encryption (Cloud) or encrypted volume (self-host) [I]; backups encrypted; the secret key never in the app | `infra/scripts/backup.sh` | PT-MOB-02 (bundle grep); restore drill | `bundle-grep.txt` |
| BR-06.1 | « Les numéros de téléphone personnels ne doivent pas être exposés directement lorsqu'une alternative sécurisée est possible » | No phone field anywhere; in-app 1:1 chat with quick replies is the channel; the wallet never uses phone-number transfers (opaque partner references only) | schema; chat | T-INV-02 (no `phone%` column outside `auth.users`, which stays empty); PT-PHONE-01 (no phone pattern in any response) | CI log, `response-grep.txt` |
| BR-06.2 | same | Chat nudge: typing a Lebanese mobile pattern shows a one-line safety tip (never blocks) | `apps/mobile/src/chat/` | Unit test | — |
| BR-07.1 | « La géolocalisation ne doit être activée qu'avec le consentement explicite de l'utilisateur » | The app works fully without location (pins dropped on the map); the OS prompt appears only after an in-app explainer and a tap; When-In-Use only; a driver must accept the `live_location` consent to publish a trip, but a refused OS permission never blocks the app or the trip (§8 L-1; amended Thu 8 Oct 2026, S0-58) | `apps/mobile/src/location/` | Maestro flow `location-denied.yaml`; T-CI-PERM (no `ACCESS_BACKGROUND_LOCATION`, no `requestBackgroundPermissionsAsync`, no geofencing API) | video, CI log |
| BR-07.2 | same | Consent recorded and withdrawable (`consents`: `location_pin`, `live_location`); `live_location` is a condition of publishing any trip, in both directions: withdrawing it blocks future publishes, and a published trip not yet started asks again at Start trip (amended Thu 8 Oct 2026, S0-58) | `record_consent`, privacy centre, the publish RPC | T-CONS-01..04, with a publish refused without a current `live_location` consent | `pgtap.txt` |
| BR-07.3 | same | Live sharing (core since Thu 8 Oct 2026, S0-58; was extra 2): started only by the driver's Start trip tap, with the consent given at publish after the disclosure sheet, never by a push or a timer; no Stop or Pause button during a trip, the automatic stop rules end it (§8 L-5); passengers never share location | §8 | PT-LIVE-01..06; Maestro `day-03` (the live-share flow, was `e2-01`) | video |
| BR-08.1 | « Utilisation de données fictives pour le développement, les tests et les démonstrations » | Deterministic fictitious seed (~40 users, ~60 trips); the seed refuses any target but local and staging | `supabase/seed/` | T-SEED-01 (same hash twice); T-SEED-02 (refuses a production URL) | CI log |
| BR-08.2 | same | Fictitious identities only: Keycloak realm users and our own Entra test directory users; `.test` and test-tenant domains allowed only outside production | `infra/keycloak/`, the GUCs `app.auth_allowed_providers`, `app.auth_allowed_tids`, `app.auth_allowed_email_domains` (section 01 §6.1) | T-CONF-02 (production config rejects them) | `config-check.json` |
| BR-08.3 | same | PII scanners: gitleaks rules for Lebanese phone numbers, `@usj.edu.lb` / `@net.usj.edu.lb` addresses and real-format plates in fixtures, pre-commit and CI | `security/gitleaks.toml` | CI job `secrets-pii` | `gitleaks.json` |
| BR-08.4 | same | MockWallet with fictitious money and the « MODE TEST » banner; production refuses the mock provider | `packages/wallet/`, `infra/mockwallet/` | T-WAL-MOCK-01..03 | `pgtap.txt` |
| BR-09.1 | « Respect des bonnes pratiques de développement sécurisé (OWASP Top 10) » | Secure workflow: tests first, one PR per step, security-critical PRs read line by line, `/security-review` on auth, RLS, RPC, Storage, Realtime, Edge Function, wallet, pricing, live-location and console changes | `.github/PULL_REQUEST_TEMPLATE.md`, `CLAUDE.md` | PR checklist (§23.1) | PR history |
| BR-09.2 | same | CI security pipeline: Semgrep CE, gitleaks, osv-scanner, pnpm audit, Splinter, pgTAP matrix, zizmor, Trivy, ZAP, MobSF, testssl, SBOM | `.github/workflows/` | Gates (§18.3) | `security/reports/` |
| BR-09.3 | same | Top 10:2025 and API Top 10 traceability (§1.2–§1.3) | dossier §2 | Checklist | dossier |
| BR-10.1 | « Protection contre les vulnérabilités courantes (injections, … ) » | Injection: parameterised calls, static SQL in RPCs (`format('%I', …)` / `%L` only if dynamic SQL is unavoidable), no string-built PostgREST filters | migrations, `packages/api-client/` | Semgrep custom rules `sql-execute-concat`, `postgrest-filter-interp`; ZAP API scan; PT-INJ-01..04 | `semgrep.sarif`, `zap-api.html` |
| BR-10.2 | « … XSS … » | XSS: React Native `<Text>` renders no HTML; console uses React escaping, no `dangerouslySetInnerHTML`, strict CSP; links shown as text and opened only after confirmation, `https:` only | `apps/console/`, `apps/mobile/src/chat/` | Semgrep `p/react` + custom; ZAP baseline; PT-XSS-01..03 | `zap-baseline.html` |
| BR-10.3 | « … contrôle d'accès défaillant … » | §6 and §7 (BR-02.x) | — | Matrix | `rls-matrix.html` |
| BR-10.4 | « … exposition de données sensibles … » | Minimal responses (ASVS 15.3.1, 14.2.6), masked plate, generic errors, no stack traces | RPC return types | PT-BOPLA-03, PT-ERR-01 | `response-grep.txt` |
| BR-10.5 | « … etc. » | Business-logic abuse: seat locks, idempotency keys, business limits, wallet double-spend guard, signed webhooks, SSRF allowlist, deep-link validation | §10, §14, §15 | PT-BIZ-*, PT-WAL-*, PT-DL-01 | logs |
| BR-11.1 | « Fourniture d'une description des mesures de sécurité mises en œuvre dans la documentation du projet » | The Security & Privacy dossier (§24) generated partly from this matrix, the RLS matrix and the inventory; the reviewer kit `pnpm security:all` | `docs/sd/`, `security/` | Dossier completeness check (no stub section) | dossier PDF |
| BR-12.1 | « …soumis à une validation de sécurité par l'USJ… L'USJ se réserve le droit de demander des corrections » | Reviewer kit, known-issues register with severity and planned fix, go-live checklist, `SECURITY.md` disclosure contact (STI after handover), runbooks, fix window offered during the 4–6-week handover; a pre-production test window on staging offered to STI, with written rules of engagement (targets, hours, accounts, out-of-scope hosts, stop contact) and a retest of each finding (SD Annex J; added Wed 7 Oct 2026, ADD-SEC) | `docs/sd/known-issues.md`, `SECURITY.md`, `docs/runbooks/` | Pentest retest (§25.6) | register |
| ADD-AUTH | « la version finale de la solution devra impérativement être intégrée au système d'authentification Microsoft de l'USJ … les candidats pourront toutefois utiliser une authentification locale ou un environnement Microsoft Entra gratuit » (addendum of 7 Oct 2026; row added Wed 7 Oct 2026) | Production signs in only through USJ's Entra tenant (BR-01.1–BR-01.6). Design and pre-selection: Keycloak and our own free Entra test directory (AT-1 Branch B, fired Wed 7 Oct 2026). Working reading (index §8; e-mail 2, question 1): the final version is the one deployed with STI after the selection, so the 18 Jan submission is switch-ready (01 §8.4–§8.5, §8.4.1) | `infra/compose/.env.example` (`AUTH_PROVIDER`, `AZURE_*`, `KEYCLOAK_ENABLED`), 01 §8, DG chapter 05 | AC-ARCH-6; AC-ARCH-5 (a production `.env` with Keycloak on is refused) | AT-1 clip, `config-check.json` |
| ADD-TECH | « l'utilisation de technologies et de composants open source est fortement encouragée. Pour la base de données, PostgreSQL est recommandé » (row added Wed 7 Oct 2026) | The licence and openness register with exit paths (01 §3.1); PostgreSQL 17 as the only DBMS (01 §3.2); the licence allow-list with `security/licence-exceptions.yaml` (09 A3, §18.1) | 01 §3.1–§3.2, `tools/checks/licences.ts`, TD chapter 15 | the licence check in `static` (blocking); review of each new service's register row | licence report, `sbom.cdx.json`, TD chapter 15 |
| ADD-SEC | « la solution retenue devra faire l'objet de tests de sécurité appropriés et démontrer sa compatibilité avec les mécanismes de sécurité de l'USJ, notamment le WAF …, ainsi qu'avec les exigences applicables en matière de protection des données » (row added Wed 7 Oct 2026) | Binds the selected solution before go-live (index §8; e-mail 2, questions 2 and 3). For 18 Jan we bring the evidence: this section's tests (§18, §25, the security test plan of Annex J), the client-IP chain (ADD-SEC-IP), WAF compatibility and USJ's security mechanisms (ADD-SEC-WAF, §16.6), USJ's data-protection policies (ADD-SEC-DP, §20.14) | the three sub-rows below | the self-pentest (§25) and the WAF lane (PT-WAF-01..06) | pentest report, `evidence/waf/<date>/`, SD |
| ADD-SEC-IP (added Wed 7 Oct 2026) | same | One client address for every per-IP limit and the sign-in audit, never chosen by the client: Caddy trusts only `TRUSTED_PROXY_CIDRS`, limits on the full client IP and masks it only in logs; GoTrue reads `Sb-Forwarded-For`, which only Caddy writes (01 §7.2) | `infra/caddy/Caddyfile.tmpl`, the compose override | PT-RATE-05, PT-RATE-06; S-EDGE-1 | `evidence/pentest/<date>/` |
| ADD-SEC-WAF (added Wed 7 Oct 2026) | same | Works behind a WAF: the STI integration sheet; no bot defence on `api.*`; a JSON block page and the client error `edge_blocked`; photos as multipart; a pinned Realtime protocol; scoped exclusions; masked WAF logs; the OWASP CRS lane on separate staging hostnames (01 §7.4; §16.6) | `infra/waf/`, `docs/dg/waf-integration.md`, `apps/mobile/src/lib/errors.ts`, the console's `ErrorMessage` | PT-WAF-01..06; the weekly `waf-lane` | `evidence/waf/<date>/` |
| ADD-SEC-DP (added Wed 7 Oct 2026) | same | USJ's 2022 and 2023 policies mapped (§20.14): DPO approval before any processor gets personal data (§20.6), CoUSJ's row in USJ's « Calendrier de conservation », the backup-tape handling, the WAF-log rows (§19.1, §20.4); the staff confidentiality commitment signed before console access (§13.1, §20.14; added Wed 7 Oct 2026) | `docs/data-inventory.yaml`, SD chapter 6, the DG go-live checklist | PT-LOG-01 (WAF log included); T-RET-01..10 | SD chapter 6, Annex C item 12 |
| ADD-DOC | « les candidats devront fournir une documentation technique et fonctionnelle complète permettant la reprise, le déploiement et l'exploitation de la solution » (row added Wed 7 Oct 2026) | Mandatory for every candidate at submission (index §8). The docs set of 09 §9 (docs index, TD, FS, IG, DG, UG, AG, SD, CR; sub-rows ADD-DOC-ARCH … ADD-DOC-FEAT, `BUILD-STEPS.md` §10.2); this dossier (BR-11.1) covers the security part | `docs/` | `docs:check`, `rcm-check`, `fs-coverage`; the stranger test (B107) and the DG rehearsal (B108) | the PDFs |

### 2.2 Other brief lines with security or privacy weight

| ID | Brief line | Control | Where | How tested | Evidence |
|---|---|---|---|---|---|
| BR-F1 | « l'authentification des utilisateurs via leur compte institutionnel » | BR-01.x | §5 | §5.12 | as BR-01 |
| BR-F2 | « la communication entre conducteurs et passagers » | Chat only inside an accepted booking (1:1, opens at acceptance), text and quick replies, no attachments, block and report on every message, limits, retention (§9.4) | `send_message`, RLS on `conversations`/`messages` | PT-BOLA-05..06, PT-BIZ-05 | `pgtap.txt` |
| BR-F3 | « l'envoi de notifications relatives aux trajets et aux demandes » | Generic lock-screen text, payload = `{type, id, url?}` only (§15.7; amended Tue 1 Dec 2026, B25: it said `{type, id}`), tokens deleted at logout and deletion, dead tokens pruned; no push about a member the recipient blocked | `notify-dispatch`, `private.emit` | PT-PRIV-05 (lock screen), T-NOTIF-01..03 | screenshot |
| BR-F4 | « un mécanisme de signalement/modération en cas d'abus ou de comportement inapproprié » | Report and block everywhere; moderator queue with report-scoped evidence; warn → suspend (7/30 days) → ban (admin) with reason and audit; appeal by contest (§13) | `create_report`, `block_user`, console | T-MOD-*, PT-MOD-01..04 | `pgtap.txt` |
| BR-F5 | « un système de profils/vérification (photo, informations sur le véhicule) et d'évaluation » | Name from the IdP, never editable; verification is shown as the earned "✓ Verified" mark (a milestone: one completed ride, or one drive in which someone rode, kept for good; S0-35, S0-38) and SSO membership as the plain line "Signed in with a USJ account" (no role shown, S0-19); faculty optional and member-entered (S0-20); photos EXIF-stripped in a private bucket; ratings only between participants of a completed trip, double-blind, average after 3 (§13.5) | `media-upload`, RLS on `ratings` | PT-STO-01..03, T-RATE-01..05 | `pgtap.txt` |
| BR-F6 | « une attention particulière à la protection des données personnelles des utilisateurs » | §20 (Law 81/2018 mapping, GDPR benchmark, inventory, consents, export, deletion, DPIA-lite) | `docs/sd/` §6 | PT-PRIV-01..05 | dossier |
| BR-C1 | « L'accès doit être aux membres de la communauté USJ uniquement » | BR-01.2/01.3 (tenant members only, guests rejected); no public web surface except the console sign-in page (SSO) and the static `www` pages (privacy notice, charter, the Google Play deletion page with its contact address), which carry no member data | §5 | PT-AUTH-03 | `auth.txt` |
| BR-C2 | « privilégier des technologies… gratuits et/ou open source… dépendances… payants… justifiées » | Every security tool is free/open source (§18.1); paid items (traffic API free tier, an optional Apple account) justified in the cost table; free proprietary services listed too, each with its open-source exit path or the reason there is none (platform-imposed), in 01 §3.1 (amended Wed 7 Oct 2026, ADD-TECH); CodeQL not used on the private repo (licence) [V, 05 V.1 #7] | `docs/td/costs.md` | Review | dossier |
| BR-C3 | « Le code source complet devra être fourni à l'USJ » | No secret in the repo (gitleaks full history); `.env.example` names every variable; SBOM and licence report shipped; reproducible install from the IG | repo | gitleaks history scan; stranger test | `sbom.cdx.json` |


---

## 3. System context, trust boundaries, assets and actors

### 3.1 Context (v1)
```
 TB1 Member's phone (untrusted)                       TB2 Identity provider (trusted, external)
 ┌──────────────────────────────┐   OIDC code+PKCE    ┌───────────────────────────────────────┐
 │ CoUSJ app (Expo SDK 57)      │ ─ system browser ─► │ prod: USJ Entra tenant 2ad96934-…     │
 │ LargeSecureStore session     │                     │ staging: Keycloak realm usj-dev OR     │
 │ location task (live trips)   │                     │          our own Entra test directory  │
 └──────┬───────────────────────┘                     │ local: Keycloak realm usj-dev          │
        │ HTTPS / WSS (JWT)                           └───────────────────────────────────────┘
 TB3 Backend (self-hosted Docker Compose on the free staging host for staging, the same stack at USJ for production; section 01 AR-1, AR-2)
 ┌───────────────────────────────────────────────────────────────────────────────────────────┐
 │ Reverse proxy (Caddy: TLS, headers, per-IP limits, logs without query strings)           │
 │ Auth (GoTrue) + hooks · PostgREST (public = client RPCs + RLS reads; svc = service RPCs) │
 │ Realtime (private topics) · Storage (private buckets) · Edge Functions                   │
 │ Postgres 17 + PostGIS 3.3 + pg_cron · schemas: public · svc · private · wallet            │
 └──────┬───────────────┬────────────────┬───────────────┬───────────────────────────────────┘
        │               │                │               │
 TB4 Own services (host) TB5 Third parties (processors)               TB6 Admin console (own origin)
 OSRM (self-hosted)      Expo Push → FCM / APNs                       React + Vite SPA, SSO, CSP
 MockWallet pages + API  Traffic API (Mapbox, optional, X2) 
 Keycloak (staging)      OpenFreeMap tiles: emergency fallback only (01 AR-6, §9.3)
 Uptime Kuma, GlitchTip  IPT fuel page (read-only fetch)              TB7 Supply chain
                         Waze / Google Maps apps (on-device hand-off)  GitHub + Actions, npm, EAS/Codemagic
```

### 3.2 Assets (most sensitive first)
| # | Asset | Why it matters |
|---|---|---|
| A1 | Driver departure pins, passenger pickup pins, stops, and the weekly pattern of a member's trips | Together they reveal where a person lives and when they leave. APP-CONCEPT makes them visible inside USJ on purpose, so the protection is access scoping, not secrecy (§6.5) |
| A2 | The driver's live position during a trip they drive (core since S0-58: shared with the trip's booked passengers from Start trip; a condition of offering rides) | Real-time location of a person; never stored |
| A3 | Private messages and request/invite notes | Personal conversations; harassment evidence |
| A4 | Identity: full name, faculty (required at first run, S0-124b), member role (stored for console totals only, S0-37), photo (extra 1), USJ e-mail, Entra `oid`/`tid` | Linking a person to A1–A3 |
| A5 | Wallet balances, holds, ledger, withdrawal destinations (extra 6) | Money (fictitious in every environment we run) |
| A6 | Reliability records, ratings, disputes, reports, moderation actions | Reputation; possible penal-law relevance of harassment reports (Law 81 Art. 97) [V, 05 §4.1] |
| A7 | Vehicle plate and car (extra 1) | Lets someone recognise and follow the car |
| A8 | Sessions and tokens; Supabase secret key and JWT keys; Entra client secret; MockWallet webhook secret; push and traffic-API credentials | Keys to everything else |
| A9 | `audit_log` | The proof that A1–A8 were handled correctly |
| A10 | Fuel and electricity prices, pricing settings | They set how much money moves |

### 3.3 Actors
| Actor | Capability assumed |
|---|---|
| Curious member | A valid USJ account; uses the app normally, maybe a raw HTTP client with their own token |
| Harasser / stalker who is a member | As above, motivated, may create several requests, invites or reports; may target a specific person |
| Scraper who is a member | Automates searches with their own token |
| Colluding pair of members | Two valid accounts acting together (money, fake trips, fake contests) |
| Outsider | No USJ account; may hold a Microsoft account in another tenant, a guest account in the USJ tenant, or a look-alike tenant (`usj.edu`, another university [V, 07 B.1 #1]) |
| Leaver | An account that USJ has disabled but whose app session is still alive |
| Thief of an unlocked phone | Physical access to a signed-in app |
| Compromised or curious moderator / admin | Console access with a privileged role |
| Supply-chain attacker | A malicious npm package, Action or container image in CI or in the app |
| Our own mistakes | A wrong policy, a missing `revoke`, a leaked secret, a log line with a coordinate |

---

## 4. Threat model

### 4.1 STRIDE per component
| Component | S/T/R/I/D/E | Threat | Mitigation | Test |
|---|---|---|---|---|
| App ↔ IdP | S | Fake sign-in page | Sign-in only in the system browser, which shows the real Microsoft domain; MFA and Conditional Access are USJ policy [U] | Manual |
| App ↔ IdP | S/E | Authorization-code interception through a custom-scheme collision | PKCE (the code is useless without the verifier held in the app's secure storage); exact redirect allowlist; App Links / Universal Links on a USJ domain in production (§5.4) | PT-AUTH-04 |
| Auth | S | Sign-up through a non-SSO method | Only one OIDC provider per environment; every other method off; CI config check | PT-AUTH-01/02, T-CONF-01 |
| Auth | S | Foreign tenant, guest (`acct=1`), personal Microsoft account, look-alike tenant | Tenant-specific issuer on the code flow [V, 07 A.2 #3]; hooks re-check `tid` ∈ allowlist, `acct = 0`, domain, `xms_edov` | T-HOOK-BUC-*, T-HOOK-CAT-* |
| Auth | S | The ID-token grant accepts any Microsoft issuer (tenant pin enforced only on the code flow) [V, 07 A.2 #3] | The app never uses `signInWithIdToken`; both hooks re-check `tid`, so a token from another tenant creates no account and gets no JWT | T-HOOK-CAT-02 |
| Auth | S/E | Automatic identity linking merges two identities that share an e-mail [V, Supabase identity linking] | One IdP per environment (config check); manual linking off; the CAT hook refuses a user with ≠ 1 identity or whose identity `tid`/`oid` differ from `identity_links` | T-HOOK-CAT-04/05 |
| Auth | E | Privilege claim forged through the user-editable `user_metadata` | Privileges only from `user_roles` (live); the member role (stored for console totals only, S0-37) only from provider-written `identity_data`, and it grants nothing; Splinter lint 0015 = 0 | T-RLS-META-01 |
| Auth | R | A member denies an action | `audit_log` for money, moderation, consent, export, deletion; RPC outcomes stored with actor | pgTAP audit tests |
| PostgREST | I/E | BOLA on trips, requests, bookings, messages, wallet | RLS anchored on relationships; no direct table reads for non-participants; persona matrix | §7 |
| PostgREST | T/E | Mass assignment (status, seats, price, driver, campus, member role `badge`, amounts) | No direct writes; RPC-only transitions with explicit arguments; the Verified timestamp (`profiles.verified_at`, S0-38) is set only inside the transition that completes a booking or trip, never from an argument or a direct write | PT-BOPLA-01..05 |
| PostgREST | I | Enumeration of pins, stops or profiles by paging tables | Non-participants have no SELECT on `trips`, `trip_stops`, `passenger_requests`, `profiles`; search RPCs return ≤ 20 results and require a pin, a campus, a direction and a time window | PT-VIS-01..03 |
| PostgREST | D | Expensive searches, spam writes | Per-user and per-IP limits; `max-rows`; OSRM refine only for the top N [03-domain-logic §1.6] | PT-RATE-01..03 |
| PostgREST | E | `SECURITY DEFINER` function callable by `anon` or with a mutable `search_path` | `revoke … from public, anon`; `set search_path = ''`; Splinter 0011/0028/0029 | T-SEC-1..4 |
| Realtime | I | Subscribing to someone else's chat, status or live topic | Private channels only, public access off; one policy per topic prefix that re-checks membership; topic ids are random UUIDs | PT-RT-01..03, PT-LIVE-02 |
| Realtime | I | Authorization cached for the connection's life [V, 09 §3.2] | A new live topic on every roster change; forced client re-subscribe on block, cancel or suspension; JWT 1 h. *(As built Thu 17 Dec 2026, B38a M1: every end the stop rules, the kill switch and the cap job write broadcasts `live.ended` on its topic, generic (not the driver's own `stop_live_session`, nor the stale-session end inside `start_live_session`: there the driver's own app is the one that stops or restarts sharing), and a roster change sends the driver `live.restart` on their `user:` topic, so the apps leave or switch at once; the client part is a later PR. Accepted residual: a hostile app that ignores `live.ended` and never refreshes its token keeps what the driver's app sends on the old topic, which the driver's app no longer does, until the 1 h token ends.)* | PT-RT-02, PT-LIVE-04 |
| Realtime | I | Messages stored by "broadcast from database" for up to 4 days [V, 09 §3.1] | Database-sent broadcasts carry ids and states only; positions only via client broadcast (not stored) | T-LIVE-SCHEMA, code review |
| Storage | I | Listing or fetching photos; EXIF GPS in a photo (extra 1) | Private buckets; short-lived signed URLs only for ride-context viewers; uploads only through `media-upload`, which strips metadata | PT-STO-01..03 |
| Edge Functions | S/E | Missing JWT check, user id taken from the body, service key misuse | JWT verified and the user id taken from it; `svc` RPCs only; secrets in function secrets | PT-EF-01 |
| Edge Functions | S/T | Forged or replayed MockWallet events | HMAC-SHA256 over the raw body, 5-minute timestamp tolerance, `(provider, event_id)` dedupe, monotonic states (§10.6) | PT-WAL-03/04 |
| Edge Functions | I | SSRF | No user-supplied URL; outbound allowlist (§15.5) | Code review, Semgrep |
| Jobs (pg_cron) | T | A job applies a stale or partial change | Jobs lock work rows, re-check state, run each item in its own transaction, take the clock as a parameter | pgTAP job tests |
| Push | I | Lock-screen disclosure; token kept after logout | Generic text, `{type, id, url?}` payload with no name, place, amount, coordinate, e-mail, message body or token (§15.7; amended Tue 1 Dec 2026, B25: it said `{type, id}`), token deleted at logout and deletion | PT-PRIV-05 |
| OSRM / traffic API | I | Coordinates written into access logs (OSRM is GET with coordinates in the path) [V, 09 §3.5]; coordinates sent to a third party | OSRM on the private Docker network only, its access log off (01 §4 row 17); traffic API called server-side with no user id, coordinates rounded to 3 decimals (04 PV-4), only at key moments; both disclosed (amended Wed 7 Oct 2026, ADD-SEC-RECON: said "off on the proxy" and 4 decimals) | PT-LOG-01 |
| Console | S/E | Takeover of a moderator account → mass data access | SSO; step-up for high-risk actions; report-scoped evidence only; no bulk export in v1; every sensitive read audited | PT-MOD-01..04 |
| Console | T | XSS through user content (names, notes, report text) | React escaping, no raw HTML, strict CSP | PT-XSS-02 |
| Console | R | Moderator denies a ban or an adjustment | Append-only, hash-chained `audit_log` | T-AUD-01..03 |
| Device | I | Stolen unlocked phone; device backups | Keychain `WHEN_UNLOCKED_THIS_DEVICE_ONLY`; backup exclusion; session ended by an admin | PT-MOB-04 |
| Device | T | Modified app | Irrelevant by design (P-1); location evidence treated as a hint, never as proof (§12) | Matrix tests with raw HTTP |
| CI/CD | T | Compromised dependency or Action | §18 (SHA pins, lockfile, release-age delay, least-privilege tokens, protected release environment) | PT-SC-01..03 |
| CI/CD | I | Secret committed | gitleaks pre-commit, CI and full history; publishable key only in the app | PT-SC-02 |

### 4.2 Abuse cases specific to APP-CONCEPT v2
Likelihood / impact on a 1–3 scale, before → after the mitigations. Each row names the tests that prove the mitigation.

| ID | Abuse case (goal) | Where v2 raises it | L/I before | Mitigations | L/I after | Tests |
|---|---|---|---|---|---|---|
| AC-01 | **Home inference from open pins and stops**: a member learns where another member lives from a departure pin, a pickup stop or a request pin | Open route and stop visibility (APP-CONCEPT §2) | 3/3 | USJ-only access; departure-pin and pickup-pin hint with suggested nearby public places (§6.5); stops shown **without names** before acceptance; pins returned only by scoped searches (a direction, a time window and the searcher's own pin); no view of past trips for non-participants; the weekly rule never shown to non-participants (*amended Wed 23 Dec 2026, S0-58: only the weekdays of the trip's own active series, on that trip's page and search row, for the person card's "Drives this trip every Monday"*); blocks hide both ways; exact coordinates coarsened 30 days after the trip; admin switch `visibility.stops_before_acceptance` (§6.5) | 2/2 | PT-VIS-01..07 |
| AC-02 | **Bulk collection of pins** (a "who lives where" map) by automating searches | Open visibility; every USJ campus since the campus update of 2 Oct 2026, so more destinations to sweep | 2/3 | Search RPCs need a pickup pin inside the service area of the chosen campus, a campus, a direction and a time within 7 days; ≤ 20 results; per-user limits (§14) counted across every campus, so switching the campus never resets them; daily volume flag for moderators; no export of search results; results cannot be paged beyond the cap | 1/2 | PT-RATE-02, PT-VIS-03 |
| AC-03 | **Targeting a specific person's commute** (repeated searches around their pin, watching their weekly trips) | Open visibility + recurring trips | 2/3 | Everything in AC-01/02; the target can **block**, which removes each from the other's search, pins, requests and invites without telling the blocked member; searches show occurrences only (*amended Wed 23 Dec 2026, S0-58: a row also says the weekdays its driver repeats that trip on; residual risk to be confirmed by the student with this change*); a report category "stalking or unwanted contact"; moderator can suspend at once | 1/2 | PT-VIS-05, T-BLK-01..06 |
| AC-04 | **Harassment through invites, requests and notes** (unwanted repeated contact) | Two-sided pins and invites | 3/2 | One open invite per (driver, passenger); after a decline, no new invite or request between the pair for 7 days; per-day caps; notes ≤ 200 chars, plain text, reportable; block and report on every invite and request card; no chat before acceptance | 1/2 | T-REQ-*, PT-BIZ-06 |
| AC-05 | **Spam invites or requests** to flood drivers or passengers | Two-sided pins and invites | 3/1 | Caps in §14; max pending per passenger and per trip [03-domain-logic §1.6]; expiry rules (15 min before departure or 12 h, 03 DL-11) | 1/1 | PT-RATE-03 |
| AC-06 | **Chat harassment** after a trip | 1:1 chat | 2/3 | Chat exists only for an accepted booking; read-only a week after the trip (168 h; S0-126, as built in B35); block closes it at once; report snapshots the thread into `reports.evidence` (legal hold); message rate limits | 1/2 | PT-BOLA-05, T-CHAT-* |
| AC-07 | **Impersonation or outsider access** | Full-name display | 2/2 | Name from the IdP, not editable; every member has passed the tenant, guest, domain and ban checks, which the app states once as "Signed in with a USJ account" (S0-35); no other sign-in path; "impersonation" report category | 1/2 | PT-AUTH-03 |
| AC-08 | **Account takeover** (phished USJ credentials, stolen phone) | — | 2/3 | USJ's MFA policy [U]; system-browser SSO; 1 h tokens with rotation; secure storage; step-up before deletion, withdrawal and admin actions | 1/3 | PT-SESS-01..05 |
| AC-09 | **Following the driver after the trip** through the live map | Live location (core since S0-58, required of drivers) | 2/3 | Sharing ends at arrival at the trip's campus or at the last drop-off; hard cap; a new topic per session and per roster change; no trail, no history; passengers only see the current dot while the session runs | 1/1 | PT-LIVE-01..06 |
| AC-10 | **A cancelled or rejected passenger keeps seeing the live position** | Live location | 2/2 | Roster change ends the session and starts a new random topic; RLS re-checks accepted status on join | 1/1 | PT-LIVE-04 |
| AC-11 | **Unfair "Absent" mark** by a driver to collect 100 % | No-show rule | 2/2 | « Absent » opens 5 min after the pickup time [APP-CONCEPT §2, 03 DL-1]; the passenger is notified at « I'm here » (offered first, not required) and at the mark, and can contest; the timeline shows whether « I'm here » preceded the mark (APP-CONCEPT's rule is final for v1; the stricter variant is a v2 candidate, 03 OQ-5 closed by the critic pass); money stays held through a 24 h contest window; evidence timeline for the moderator (§12) | 1/1 | T-PEN-01..04 |
| AC-12 | **False "driver didn't come" report** to get a refund and mark the driver | No-show rule | 2/2 | Refund only after the driver's 24 h contest window [DL-5]; driver contest opens a dispute; evidence timeline; false claims upheld against the claimant count as a reliability event | 1/1 | T-PEN-05..07 |
| AC-13 | **Arrival time gamed** to avoid the late-arrival rule (driver) or to claim one (passenger) | Late-arrival rule | 2/2 | Late arrival measured by the geofence event, else the driver's tap, never by the passenger's tap [DL-12]; server receive time bounds device time [03 §1.5]; plausibility flags (too early, far, mock location seen); passenger contest; moderator decision; location evidence is a hint, not proof | 1/1 | T-ARR-01..06 |
| AC-14 | **Retaliatory ratings or reports** | Ratings, reports | 2/1 | Double-blind ratings; average only after 3; a 1–2-star rating offers a private report instead of public text; reports are reviewed by a human; repeated unfounded reports lower the reporter's standing for moderators | 1/1 | T-RATE-*, T-MOD-* |
| AC-15 | **Price manipulation** (a driver raising the price, a client sending a price, a car with inflated consumption) | Fair pricing (extra 3) | 2/2 | The server computes every price; the driver can only lower it or make it free; consumption only from `vehicle_models` rows; only an approved fuel price is used; the legal ceiling is a hard cap; the price is locked at acceptance | 1/1 | T-PRC-*, PT-PRICE-01..03 |
| AC-16 | **Double-spend / race on holds** | Wallet (extra 6) | 2/2 | Row locks in a fixed order, a non-negative balance CHECK, idempotency keys, one hold per booking occurrence (§10.4) | 1/1 | T-WAL-RACE-01 |
| AC-17 | **Collusive fake trips to move money** | Wallet | 1/2 | Named SSO members only; server-computed, capped prices; every trip has one USJ campus at one end (no campus ↔ campus, no free destinations, S0-30); per-driver paid-trip cap; pair-frequency flag; legal inflow limit; licensed partner's AML in production (§10.7) | 1/1 | T-WAL-FLAG-01 |
| AC-18 | **Forged or replayed payment events** | Wallet | 2/3 | Signed, timestamped, deduplicated events; the provider is re-queried when in doubt (§10.6) | 1/1 | PT-WAL-03/04 |
| AC-19 | **Mock money mistaken for, or turned into, real money** | MockWallet | 1/3 | « MODE TEST » banner on every wallet screen; amounts suffixed "(test)"; production refuses `provider = mock`; no real account numbers are ever collected in mock mode (§10.9) | 1/1 | T-WAL-MOCK-01..03 |
| AC-20 | **Admin or moderator abuse** (reading chats, viewing positions, unfair bans, balance edits) | Console | 2/3 | Report evidence, and the report's own thread with a reason, audit and a limit of 20 an hour; no access to live positions; ban needs the admin role [DL-10]; adjustments only as new journals with a reason and a second approver above US$20; every sensitive read and write audited; audit log readable but not editable by admins | 1/2 | PT-MOD-01..04, T-AUD-* |
| AC-21 | **Fuel-price poisoning** (a wrong or manipulated source value) | Pricing | 1/2 | Hard and soft checks; every new table waits for an admin approval with a reason; append-only history; freeze switch [V, 11 §1.6]. *Amended Sat 26 Dec 2026 (B69), after the student's S0-139 of Fri 16 Oct 2026: a fetched value that passes the hard checks applies without an approval, audited as the system; one that fails keeps the last price and alerts the admins. The soft checks are notes only, so a wrong but plausible value applies, and until the admin entry and the freeze have their calls it cannot be corrected for the same date. The impact therefore stays 2 (it was 1 with the approval); `features.pricing` stays off until the admin entry is built* | 1/2 | T-PRC-FUEL-* |
| AC-22 | **Ban evasion by delete and re-create** | Account deletion | 2/1 | A keyed hash of `tid:oid` kept for the ban's duration and checked by the Before User Created hook (§13.3) | 1/1 | T-HOOK-BUC-08 |
| AC-23 | **Leaver keeps access** | — | 3/1 | 30-day absolute session → re-SSO, which Entra refuses for a disabled account; admin "end all sessions" | 1/1 | PT-SESS-04 |
| AC-24 | **Under-18 user** | 18+ audience | 2/2 | 18+ attestation at first run (no date of birth stored); charter; report category; honest residual risk | 2/1 | T-ATT-01 |
| AC-25 | **Phishing links in chat or notes** | Chat | 2/2 | Links shown as plain text; opening needs a confirmation showing the full host; `https:` only; no payment ever happens through a link (the wallet is in-app) | 1/1 | PT-XSS-03 |
| AC-26 | **Safety-cancel penalty dodge**: a member blocks to cancel for free | Blocks + penalties | 2/1 | A block cancels shared future bookings as system cancellations (no fee, no mark) but logs them for moderators [DL-9]; repeated patterns are visible in the console | 1/1 | T-BLK-05 |
| AC-27 | **Location or identity leaking through logs** | Live location, OSRM, traffic API | 2/2 | Coordinate-free and body-free logs (§19); OSRM access log off; grep test after the golden path | 1/1 | PT-LOG-01 |
| AC-28 | **Denial of service through heavy features** (detour computations, traffic API quota) | Matching, ETAs | 2/2 | Refine only the top N; per-user limits; traffic API only at key moments with a daily budget and the free OSRM estimate as fallback | 1/1 | PT-RATE-01 |
| AC-29 | **The carpool used as a paid taxi service** (a member asks for a driver to come to them, or a driver runs paid rides for profit), which would break the cost-sharing framing of Law 243/2012 (campus update, S0-33) | The map-first "Where to?" Home looks like a taxi app (S0-31) | 2/2 | §11.1: a passenger only joins a trip a driver already published; no flow sends, dispatches or summons a driver; one end is always a USJ campus (S0-30); the server computes the cost share, capped at the full cost of the trip (PR-1, PR-6); 2 paid trips per driver per day (§10.7); "cost share", never "fare" (06 R-13); the charter's "not a taxi service" clause | 1/2 | PT-PRICE-01..03; `rpc-matrix.yaml` review (no RPC asks a driver to come to a passenger); copy review |

### 4.3 Residual risks (accepted, stated in the dossier)
| # | Risk | Why accepted | Watch |
|---|---|---|---|
| RR-1 | A member who searches normally can still see an exact departure pin and unnamed stops | APP-CONCEPT's deliberate choice for usefulness; mitigated by USJ-only access, hints, scoping, limits and blocks | Search-volume flags; the admin switch (§6.5) |
| RR-2 | Location-based evidence (geofence, distance buckets) comes from the driver's phone and can be faked on a modified device | No free, reliable attestation on both platforms; money stays held through a contest window and a human decides | Dispute rates per member |
| RR-3 | A passenger can screenshot the driver's live position | Blocking screenshots harms accessibility and our own demo recordings [V, 09 §3.7 T5]; only the current dot is shown | Charter clause |
| RR-4 | A minor may lie on the 18+ attestation | No age data from the IdP; collecting a date of birth would breach P-4 | Report category |
| RR-5 | (Withdrawn by the integration pass: staging is self-hosted, section 01 AR-1, so no platform log records caller IPs; Caddy logs mask IPs, 01 §7.2) | — | — |
| RR-6 | The Entra client secret is a long-lived static credential [V, 07 A.2 #4] | The Supabase Azure provider uses a client secret | 6–12-month lifetime, rotation runbook, STI owns it |
| RR-7 | No certificate pinning, no root/jailbreak detection | §16.4 | MASVS L2 roadmap |
| RR-8 | Unsigned OTA updates are not possible to avoid at $0 unless OTA is off | EAS Update code signing is a paid plan [V, 05 V.1 #41] | OTA disabled in production builds |
| RR-9 | A member who rides with someone over time can notice that their "Verified" mark has gone; with the X4 no-show count unchanged, they may guess that a moderator acted (never which action, nor why) (S0-35, Fri 2 Oct 2026) | The mark is worth showing only if a no-show or a sanction can remove it (the student's choice); it shows only in ride contexts, an absent mark looks the same as a new member's, nothing names the cause, and the next clean trip restores it | OQ-S14; reports or support questions that cite a lost mark. **Retired Fri 2 Oct 2026 (S0-38):** the mark is a milestone that nothing removes, so it cannot go and nothing can be inferred from it; OQ-S14 is withdrawn |


---

## 5. Identity and authentication

### 5.1 Environments and identity providers
Exactly **one** sign-in provider is enabled in **production** (`azure`) and in local/CI (`keycloak`). **Staging enables two** (`keycloak` and `azure`, 01 §8.1, AR-5): the demo must switch to the real Microsoft page and back without a redeploy, and AT-1's done-when signs in with both. This is safe because the two populations have **disjoint e-mail domains** (`demo.usj.test` / `net.demo.usj.test` vs the test directory's `*.onmicrosoft.com`), manual linking is off, and rule C1 refuses any user with more than one identity, so GoTrue's automatic linking by e-mail can never merge a Keycloak persona with an Entra user (critic pass, 28 Sep 2026: this replaces the earlier "never both at once" rule, which contradicted 01 and AT-1). The config check enforces "one provider" in the production profile and "two providers with disjoint allowed domains" in the staging profile.

| Environment | Identity provider | Supabase provider | Allowed `tid` (GUC `app.auth_allowed_tids`, 02 §1.1) | Allowed e-mail domains (GUC `app.auth_allowed_email_domains`) | Users |
|---|---|---|---|---|---|
| local | Keycloak 26.x, realm `usj-dev`, in Docker | GoTrue's built-in `keycloak` provider (01 §6.2, §8.2; amended Wed 7 Oct 2026, ADD-AUTH: it was called a custom OIDC provider here; PKCE runs between the app and GoTrue, while GoTrue → Keycloak is a confidential client with its secret) | the realm's fixed fake tenant UUID (set by the seed) | `demo.usj.test` *(amended Mon 16 Nov 2026, B01b realign, audit of Fri 13 Nov 2026: and `net.demo.usj.test`, the student personas' domain, as 01 §8.1 and the staging row have it; `tools/keycloak/auth-gucs.ts` already sets both)* | ~40 fictitious personas (§22) |
| staging | Keycloak `usj-dev` on the staging host over HTTPS **and**, from AT-1, our own Entra test directory (Azure provider with that directory's tenant URL); the public `auth.provider` setting chooses which one the app's button opens | `keycloak` **and** `azure` | the realm UUID **and** the test directory's tenant id | `demo.usj.test`, `net.demo.usj.test` **and** the test directory's `*.onmicrosoft.com` domain | fictitious only |
| production | USJ Microsoft Entra ID | `azure`, tenant URL `https://login.microsoftonline.com/2ad96934-43e5-41c2-9761-f335fe214cc3` (corrected Thu 24 Dec 2026: no `/v2.0`, Auth appends it itself, as 01 §6.2 has it) | `2ad96934-43e5-41c2-9761-f335fe214cc3` only | `usj.edu.lb`, `net.usj.edu.lb` (`hdf.usj.edu.lb` off unless USJ asks) [V, 07 B.1 #1] | real members; the app registration is created by STI, separate from any dev registration [V, 03 §4.3] |

- **Keycloak hardening (local and staging):** user self-registration off; no default or demo admin credentials (the admin password is generated at install, stored in the staging host `.env`, and the admin console is reachable only through an SSH tunnel or an IP allowlist, never publicly) (ASVS 6.3.2); five flat protocol mappers (`tid`, `oid`, `acct`, `xms_edov`, `roles`, each with "Add to userinfo" on; 01 §8.2) put the claims at `custom_claims.tid`, `custom_claims.oid` … through GoTrue's built-in `keycloak` provider, as on the Azure path (amended Wed 7 Oct 2026, ADD-AUTH: the earlier single `custom_claims` object would have been nested one level too deep [V, GoTrue `keycloak.go`]), so the downstream claim shape is identical to Entra's [V/I, 03 §4.4]; the login page carries the banner "Test sign-in — fictitious users only". *Amended Thu 24 Dec 2026 (B16):* the personas' password is public, so on staging the two personas the demo data gives a staff role (`joseph.chahine`, `lina.fares`) have a private one, `STAFF_PERSONA_PASSWORD` in the host's `.env`: before it gives a role, `demo-reset.sh` closes the two accounts, restarts Keycloak (which ends a password-change form opened with the public password), sets it on the realm, removes their other credentials, ends their Keycloak sessions and opens them again, and it refuses to run while the value is missing, holds the public password or is short (`docs/runbooks/demo-reset.md`).
- **Our Entra test directory (staging):** fake users only; the directory's own admin account uses MFA; its app registration is single-tenant with the same scopes and optional claims as production; its client secret lives only in the staging Auth configuration.
- **Never** the real USJ tenant before STI registers the app, and never a real USJ account in any environment we run (P-8).

### 5.2 The claims contract
| Claim | Source | Used for | Never used for |
|---|---|---|---|
| `tid` | ID token (`custom_claims`) | Tenant gate; half of the identity key | — |
| `oid` | ID token (`custom_claims`) | The other half of the identity key: immutable for a user within a tenant [V, 03 §4.3] | Display |
| `acct` | Optional claim | `0` (member) allowed, `1` (guest) rejected [V, 05 V.1 #20] | — |
| `xms_edov` | Optional claim (emitted only when `email` is also present [V]) | Must be `true` | — |
| `email` | ID token | Domain allowlist as defence in depth; stays in `auth.users` only | Authorization, identity key, display to others (Microsoft: mutable, never for authorization [V]) |
| `name` / `given_name` / `family_name` | ID token (`given_name` / `family_name` are Entra optional claims, added to the app registration) | `profiles.first_name` / `last_name` (02 §6.1.1, with the fallback from `name`), read-only for the member | — |
| `roles` (app roles) or `groups` | Optional; only if STI configures them | The **member role** (02 `profiles.badge`: student / teacher / PSG), **kept for console statistics only and never shown to members** (S0-19, S0-37; OQ-S12 settled), in this order: app role → group object id mapped in `app_settings['auth.badge_groups']` → e-mail domain (`net.usj.edu.lb` → student); stored with 02's `badge_source` ∈ `idp_role` (an app role or a mapped group), `email_domain`, `self_declared`, `admin` [V, 07 A.2 #1]. A self-declared choice is no longer asked by default (OQ-S13) | Privileges (the role carries no rights; APP-CONCEPT §2); anything shown to another member |
| `preferred_username`, `upn` | — | Ignored | Anything |

- Hooks read claims from `auth.identities.identity_data` (written by the provider), never from `raw_user_meta_data` / `user_metadata`, which the member can edit [V, 03 §4.4]. Both providers put these claims at `identity_data.custom_claims` (Azure from the ID token, Keycloak from the userinfo response through the flat mappers of 01 §8.2) [V, GoTrue `oidc.go` and `keycloak.go`]; spike **S-AUTH-1** (a) confirms it on the pinned GoTrue (amended Wed 7 Oct 2026, ADD-AUTH).
- Scopes requested: `openid profile email`; **no Microsoft Graph API permission** (ASVS 10.2.3) [V, 03 §4.3]. `offline_access` is not requested (amended Wed 7 Oct 2026, ADD-AUTH): it only makes Entra issue a refresh token, which Supabase hands to the client as `provider_refresh_token` and neither stores nor refreshes [V, https://supabase.com/docs/guides/auth/social-login]; GoTrue's own session refreshes without it, GoTrue's Azure provider adds only `openid` by itself [V, https://raw.githubusercontent.com/supabase/auth/master/internal/api/provider/azure.go], and the app calls no Microsoft API.
- **Consent (amended Wed 7 Oct 2026, ADD-AUTH; "no admin consent needed" is withdrawn):** whether USJ's tenant lets members consent to these three scopes themselves is unknown. Tenant-wide admin consent is STI's call; our default request is that STI grants it (01 §8.4.1 item 6; index OQ-ID-1).

### 5.3 Supabase Auth configuration (checked by `security/config-check.ts`)
| Setting | Value | Why |
|---|---|---|
| External providers | those of §5.1 (production: `azure` only; staging: `keycloak` + `azure` with disjoint domains); all others off | BR-01.1 |
| E-mail and phone sign-up / sign-in, magic link, OTP | off | SSO only |
| Anonymous sign-ins | off | BR-01.1 |
| Manual identity linking | off (`GOTRUE_SECURITY_MANUAL_LINKING_ENABLED=false`, the default) [V] | §5.6 |
| Redirect allowlist | exact entries only: `cousj://auth/callback` (production build), `cousj-staging://auth/callback` (staging build), `cousj-dev://auth/callback` (dev build), `https://<console-host>/auth/callback`; no wildcards | RFC 8252 §7.1; different schemes per environment stop a staging build from receiving a production code [I] |
| Access-token (JWT) lifetime | 3600 s (the default; Supabase advises against < 5 min) [V] | §5.8 |
| Refresh-token rotation | on; reuse interval 10 s (default, "we do not recommend changing this value") [V] | Reuse outside the interval revokes the whole session [V] |
| Session time-box | self-host: 30 days (`GOTRUE_SESSIONS_TIMEBOX`, env name [I]); Cloud Free: enforced by the CAT hook (§5.5 rule C5), because time-boxing is a Pro-plan setting on Cloud [V] | 30-day re-SSO |
| Hooks | Before User Created → `private.hook_before_user_created`; Custom Access Token → `private.hook_custom_access_token` | §5.5 |
| API keys | new-format `sb_publishable_…` in the app and console; `sb_secret_…` only in Edge Function secrets and CI [V, 05 V.1 #6] | The secret key bypasses RLS |
| Auth rate limits | defaults kept (sign-in/sign-up 30 per 5 min per IP; token endpoint 150 per 5 min per IP) [V, 05 V.1 #18] | ASVS 6.3.1 |

The config check runs in CI against `supabase/config.toml` and the compose `.env.example`, and on staging against the live Auth server's public `/auth/v1/settings` document (enabled providers, sign-up flags) [I: the exact fields are confirmed in S-AUTH-1]. It fails if a provider outside §5.1's list for that profile, e-mail sign-up or anonymous sign-in is on, if staging's two providers share an allowed domain, if a `.test` domain or a non-USJ tenant is allowed in the production profile, or if `wallet.provider = 'mock'` or the demo profile is set in production.

*As built Thu 24 Dec 2026 (B16a part 5a):* `security/config-check.ts` reads `supabase/config.toml`, the compose
auth service and the auth values of `staging.plain.env` on every pull request. A new GoTrue setting on that service fails until the check lists it.

*As built Thu 24 Dec 2026 (B16a part 5b):* on the host, `preflight.sh` checks the `.env` before every deploy (the
providers, tenants, domains, redirect entries, token lifetime and time-box of this environment), and `smoke.sh` reads
the live `/auth/v1/settings` after it: only this environment's providers on, and e-mail, phone, anonymous, SAML,
passkeys and auto-confirm off.

### 5.4 Sign-in flows
**Mobile (Expo, RFC 8252-compliant) [V, 03 §4.2]:**
1. The first screen has one action: « Sign in with your USJ account » (staging adds the "fictitious users" label). *Amended Fri 9 Oct 2026 (S0-59):* the map of the Beirut campuses on this screen (M02) is a still picture bundled in the app (rendered by `tools/map-lab`, job `welcome-full`), not a live map, so the screen asks no map server anything before the member signs in and can read the privacy notice.
2. `supabase.auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: true, scopes: 'openid profile email' } })` on a client created with `flowType: 'pkce'` and `detectSessionInUrl: false` [V]. supabase-js keeps the PKCE verifier in the storage adapter (LargeSecureStore, §5.7). *Amended Fri 27 Nov 2026, B08b:* every authorise request carries `prompt=select_account` (`queryParams: { prompt: 'select_account' }`, 05 §6.1 step 3), so a session the provider keeps after an app-only sign-out (§5.7) is not reused silently where the provider honours it (Entra shows its account picker). *Noted Tue 8 Dec 2026 (B08b review):* Keycloak 26.8 ignores `select_account`, so the test realm always asks for the name and password instead (§5.7, Q85 A); `tools/keycloak/select-account.int.test.ts` (`pnpm idp:test`, the CI `db` job) proves what the test realm does.
3. `WebBrowser.openAuthSessionAsync(url, redirectTo)` opens ASWebAuthenticationSession / Custom Tabs, never a WebView.
4. On return the app reads **only** `code` or `error` from the callback URL; a URL carrying tokens (implicit style) is rejected with a generic error.
5. `exchangeCodeForSession(code)`; the provider tokens are dropped at once (§5.7; added Wed 7 Oct 2026, ADD-AUTH); then `get_my_account_state()`; missing attestations or consents route to onboarding (§5.10) before any other screen.
6. An `access_denied` / hook rejection shows one generic message: "CoUSJ is only for current USJ members." No reason is shown (no oracle for which check failed). *Amended Sun 11 Oct 2026 (S0-76, the student): the message is "This account can't use CoUSJ.", on the sign-in page (M02) since S0-74; still one generic line, no reason.*
7. Production upgrade path: claimed HTTPS links (App Links / Universal Links) on a USJ host once USJ serves `assetlinks.json` and `apple-app-site-association` [I, 03 §4.2]; until then PKCE makes a scheme collision harmless.

**Console (React + Vite on its own origin):** the same PKCE flow in the browser with `redirectTo: https://<console-host>/auth/callback`; the session is kept **in memory only** (a custom storage adapter with no persistence), so closing the tab ends it; the console renders nothing until `admin_whoami()` (06 §10) returns `moderator` or `admin`, and every console RPC re-checks the role server-side.

### 5.5 Hook specifications
Both hooks are `plpgsql` functions in `private`, `set search_path = ''`, executable only by `supabase_auth_admin` (`grant execute … to supabase_auth_admin; revoke execute … from public, anon, authenticated`), with the reads they need granted to that role only. Both **fail closed**: any exception returns an error object.

**Before User Created** (`private.hook_before_user_created(event jsonb) returns jsonb`). The event carries the `user` about to be created, including `app_metadata.provider` and `identities`; the hook runs for OAuth sign-ups and denies by returning `{"error": {"http_code": 4xx, "message": …}}` [V, Supabase Before User Created hook docs]. Rules, in order (first failure wins):

| Rule | Check | On failure |
|---|---|---|
| B1 | `app_metadata.provider` ∈ the GUC `app.auth_allowed_providers` of this environment (set by the deploy script) | 403 `not_eligible` |
| B2 | exactly one identity | 403 `not_eligible` |
| B3 | `custom_claims.tid` ∈ `app.auth_allowed_tids` | 403 `not_eligible` |
| B4 | `custom_claims.oid` is a UUID | 403 `not_eligible` |
| B5 | `custom_claims.acct` = 0 (number or string) | 403 `not_eligible` |
| B6 | lower-cased domain after the last `@` of `email` ∈ `app.auth_allowed_email_domains` | 403 `not_eligible` |
| B7 | `custom_claims.xms_edov` is `true` | 403 `not_eligible` |
| B8 | `private.subject_hash(tid, oid)` is not the subject of an active ban (§13.3) | 403 `not_eligible` |
| B9 | no `identity_links` row already holds this `(tid, oid)` for another user | 403 `not_eligible` |

Every rejection is recorded with a reason code (`B1`…`B9`), the provider and the time, never the e-mail or name. Whether a row written inside a rejecting hook survives is **[U]** (spike S-AUTH-2); the fallback is a `raise log` line plus a daily count in the console.

**Custom Access Token** (`private.hook_custom_access_token(event jsonb) returns jsonb`). The event carries `user_id`, `claims` and `authentication_method` (including `token_refresh`) [V, Supabase Custom Access Token hook docs]; the required claims (`iss, aud, exp, iat, sub, role, aal, session_id, email, phone, is_anonymous`) are never removed [V].

| Rule | Check or effect | On failure |
|---|---|---|
| C1 | The user has exactly one row in `auth.identities`, with an allowed provider | 403 `not_eligible` |
| C2 | Its `identity_data.custom_claims` pass B3–B5 again (defence in depth, and the only tenant check on paths that skip B, such as the ID-token grant [V, 07 A.2 #3]) | 403 `not_eligible` |
| C3 | First token: insert `identity_links(user_id, provider, tid, oid, first_seen_at, last_sso_at)` and the `profiles` row (first-login provisioning, one transaction). Later tokens: the stored `(provider, tid, oid)` must equal the identity's | 403 `not_eligible` |
| C4 | If `authentication_method` ≠ `token_refresh`: set `identity_links.last_sso_at = now()` and upsert `session_sso(session_id = claims.session_id, user_id, sso_at = now())` (used by step-up, §5.9) | — |
| C5 | `now() − auth.sessions.created_at` (for `claims.session_id`) ≤ `auth.max_session_age` (30 days) | 401 `reauth_required` → the app restarts SSO |
| C6 | `profile_private.account_status` ≠ `deleting` (02) | 403 `account_inactive` |
| C7 | Add claims `app_status` (`active` / `suspended` / `banned`), `app_priv` (array, **UI only**: RLS and RPCs re-read `user_roles` live, ASVS 8.3.2). No role claim: `app_badge` was dropped by the campus update of 2 Oct 2026, since no screen shows the member role (S0-19) | — |

Where provisioning should live (C3 in the hook, or a trigger on `auth.identities`), and whether SQL hooks return errors with the same JSON shape as HTTP hooks, are confirmed in spike **S-AUTH-1** [I].

*Amended Thu 12 Nov 2026 (B09, S-AUTH-1 (b) and (c) observed on the pinned local GoTrue, a real sign-in of a fictitious persona; to be confirmed by the student; confirmed by the student, Thu 12 Nov 2026, decisions log):* GoTrue calls the Before User Created hook before the user and its identity exist, so the event's `user.identities` is empty and the provider's claims are in `user.user_metadata.custom_claims`, which GoTrue copied from the provider at that moment and no member can have edited yet. Rules B1–B9 read the event as sent; B2 refuses more than one identity; the rule above (never `user_metadata`) holds for the Custom Access Token hook, which re-reads `auth.identities` on every token (C1–C3), so a claim read at creation is checked again from the stored identity. The Custom Access Token hook can insert the C3 rows, and both SQL hooks return the `{"error": {"http_code", "message"}}` shape: a Before User Created refusal reaches the app as `error=access_denied&error_description=not_eligible`, a Custom Access Token refusal as HTTP 403 `not_eligible` on `/token`. Rule B8 waits for `private.banned_subjects` (B40). The local allow-lists are set by `tools/keycloak/auth-gucs.ts`, not the seed (§5.1): Postgres 17 lets only a superuser set a custom setting on the database.

*Amended Thu 12 Nov 2026 (B09 review round 1; Claude, to be confirmed by the student; confirmed by the student, Mon 16 Nov 2026, decisions log):* C3 applies B6 (the e-mail domain on `app.auth_allowed_email_domains`) and B7 (`xms_edov` true) again before the first provisioning, with the same 403 `not_eligible`. An account created before the Before User Created hook existed never passed B1–B9, and C2 re-checks only B3–B5 (C1 covers B1 and B2, the `identity_links` key B9), so without them the look-alike persona (`usj.edu` in an allowed tenant) or an unverified domain would be provisioned at its next token.

*Amended Thu 12 Nov 2026 (B09 review):* C4 records the step-up only for an IdP sign-in: `identity_links.last_sso_at` and `session_sso.sso_at` move only when `authentication_method` = `oauth` (what the pinned GoTrue sends for the app's PKCE sign-in, observed in the B09 record). The rule above read as a deny-list (anything but `token_refresh`), so a token minted by an MFA verify (`totp`, `mfa/phone`, `mfa/webauthn`) or an event without a method counted as a fresh SSO and passed §5.9's step-up without a sign-in at the IdP. Any other method mints a token and leaves both times unchanged (pgTAP `06-hook-custom-access-token`).

*As built Wed 23 Dec 2026 (B40, rule B8):* both hooks look a hash up only while `private.banned_subjects` has a row, so a host with no ban needs no `ban_hash_key` (a ban cannot be written without the key). C3 applies B8 again before the first provisioning: the Before User Created hook decides whether an account exists before GoTrue creates it, so an account deleted between the two would otherwise get a new one unchecked. With a ban standing and the key missing, nobody new is provisioned. B8 does not sign out or block an account that still exists; a banned member's tokens carry `app_status = banned` (C7) and the RPCs refuse them. **Limit:** the hashes depend on the key. Changing `ban_hash_key` while a ban stands voids that ban without an error, and it cannot be re-hashed once the account is deleted (§17).

**Hook tests (pgTAP, `supabase/tests/hooks/`):**
| Test | Input fixture | Expected |
|---|---|---|
| T-HOOK-BUC-01 | Entra-shaped member, USJ `tid`, `acct=0`, `@net.usj.edu.lb`, `xms_edov=true` (production profile) | allowed |
| T-HOOK-BUC-02 | same, foreign `tid` | `not_eligible` |
| T-HOOK-BUC-03 | `acct=1` (guest) | `not_eligible` |
| T-HOOK-BUC-04 | `@usj.edu` (the look-alike brand, other tenant) | `not_eligible` |
| T-HOOK-BUC-05 | `xms_edov=false` or missing | `not_eligible` |
| T-HOOK-BUC-06 | missing `oid` / non-UUID `oid` | `not_eligible` |
| T-HOOK-BUC-07 | provider not allowed in this profile (e.g. Keycloak in production) | `not_eligible` |
| T-HOOK-BUC-08 | subject hash of an active ban | `not_eligible` |
| T-HOOK-BUC-09 | `@demo.usj.test` in the production profile | `not_eligible` |
| T-HOOK-BUC-10 | Keycloak-shaped member exactly as GoTrue's built-in `keycloak` provider writes it: a sanitised `identity_data` dump from a real B08 sign-in (fictitious persona), with flat `custom_claims` `{tid, oid, acct: 0, xms_edov: true, roles, given_name, family_name, preferred_username}` and `sub`, `name`, `email` outside `custom_claims` (local profile; added Wed 7 Oct 2026, ADD-AUTH) | allowed |
| T-HOOK-BUC-11 | the old nested shape `custom_claims.custom_claims.tid`, which a single `custom_claims` mapper would produce (added Wed 7 Oct 2026, ADD-AUTH) | `not_eligible` |
| T-HOOK-CAT-01 | normal first login | claims added; `identity_links` and `profiles` rows created |
| T-HOOK-CAT-02 | identity with a foreign `tid` that bypassed B (ID-token path simulation) | error |
| T-HOOK-CAT-03 | `token_refresh` | `last_sso_at` unchanged |
| T-HOOK-CAT-04 | user with two identities | error |
| T-HOOK-CAT-05 | `identity_links` `oid` differs from the identity | error |
| T-HOOK-CAT-06 | session created 31 days ago | `reauth_required` |
| T-HOOK-CAT-07 | deleted account | error |
| T-HOOK-CAT-08 | editing `raw_user_meta_data` to claim `admin` | `app_priv` unchanged |

### 5.6 Tenant confusion and account-linking controls
| Risk | Control |
|---|---|
| Look-alike tenant (`usj.edu`, another university with the same brand, different tenant [V, 07 B.1 #1]) | `tid` pin on the code flow and in both hooks; never authorise on names or domains alone |
| Guest accounts in the USJ tenant | `acct = 0` required (B5, C2) |
| Personal Microsoft accounts | Single-tenant issuer; `tid` pin |
| ID-token grant accepting any Microsoft issuer (only audience-checked) [V, 07 A.2 #3] | The app never calls `signInWithIdToken`; C2 re-checks the tenant at every token issue |
| E-mail changed in Entra | The account is keyed on `tid`+`oid`, so an e-mail change neither moves nor merges accounts |
| Automatic linking of identities sharing an e-mail [V, Supabase identity linking docs] | One provider per environment (config check); C1 refuses a user with ≠ 1 identity; C3 refuses an identity that differs from `identity_links` |
| A dev IdP left on in production | Config check (T-CONF-01/02) and B1/C1 provider allowlist |
| STI registers the app as multi-tenant by mistake | Tenant URL (not `common`) in the provider settings; config check asserts the issuer contains the USJ `tid`; hooks still pin `tid` |
| A tampered client that skips the app's checks | Irrelevant: every check is server-side |
| STI replaces the production app registration (a new client ID) (added Wed 7 Oct 2026, ADD-AUTH) | Entra's `sub` differs for each application while `oid` does not [V, https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference], and GoTrue keys the Azure identity on `sub` [V, https://raw.githubusercontent.com/supabase/auth/master/internal/api/provider/oidc.go]. A new client ID gives every member a new identity, which C1 or B9 refuses: everyone is locked out. Control: **the production client ID never changes; rotate the secret, never the registration** (01 §8.4.1 item 12; DG chapter 05). If a new registration is ever unavoidable: RB-AUTH-RELINK |

**RB-AUTH-RELINK (stub, added Wed 7 Oct 2026, ADD-AUTH):** written out only if STI ever has to replace the registration. Outline: (1) agree a switch date with STI and tell members; (2) before the switch, export the `(tid, oid) → user_id` list from `private.identity_links`; (3) during a time-boxed relink window, a sign-in whose `tid` + `oid` is already linked moves that link to the new identity instead of being refused by B9 or C1; (4) close the window after 30 days and check that no account was duplicated. Whether GoTrue and the hooks allow step 3 safely is a 2–3 h spike, run only if STI asks [U].

### 5.7 Tokens on the device
- **Storage:** Supabase's LargeSecureStore pattern: an AES-256 key in `expo-secure-store`, the encrypted session in AsyncStorage, because SecureStore historically rejected values over ~2 KB [V, Supabase Expo tutorial]. SecureStore option `keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY` [V, 05 S-05.4]; Android backup rules exclude the SecureStore shared preferences [V, 05 V.1 #26].
- `autoRefreshToken: true`, started and stopped with `AppState`; `persistSession: true`; `detectSessionInUrl: false` [V].
- Tokens go only where they are needed (ASVS 10.1.1): the Supabase API and Realtime. The MockWallet hosted pages, OSRM, the traffic API and the push service never receive a member's JWT; the wallet page gets a one-time opaque reference minted by an Edge Function (§10.9).
- **Provider tokens discarded (added Wed 7 Oct 2026, ADD-AUTH):** the session that `exchangeCodeForSession` returns carries the IdP's `provider_token` and possibly a `provider_refresh_token`; Supabase returns them to the client and neither stores nor refreshes them [V, https://supabase.com/docs/guides/auth/social-login]. CoUSJ never calls an IdP API, so both storage adapters (LargeSecureStore in the app; `consoleAuthStorage` in the console, 06 §4.3) delete the two fields before they write the session, and the sign-in code drops them from the in-memory result. Unit test **T-AUTH-UNIT-02**: after a mocked exchange that returns both fields, neither is in storage, in memory or in any log line (app and console).
- Tokens are never logged, never put in URLs, never shown in error screens.
- **Logout:** `signOut({ scope: 'local' })`, delete the key and ciphertext, unregister the push token (`unregister_push_token`), clear the query cache, the offline trip card and any in-memory position. The console's Sign-out is designed to open the IdP's end-session page as well (Entra: `https://login.microsoftonline.com/<tid>/oauth2/v2.0/logout`; Keycloak: the realm's logout endpoint), with a redirect back to `/login` (06 §4.4); on the test server the app opens Keycloak's page too (below). The app has no "Sign out everywhere" (below; the lines that promised it were taken out Thu 24 Dec 2026).
- **Decided Fri 27 Nov 2026, B08b (the student's answer of Thu 26 Nov 2026, Questions tab Q8):** in the app, Sign out ends the session in the app only (`signOut({ scope: 'local' })`). The app never opens the provider's logout page, and it has no "Sign out everywhere" button. The provider's own session may therefore stay in the phone's browser, so every authorise request carries `prompt=select_account` (§5.4 step 2).
- **Decided Sat 28 Nov 2026, B08b (the student's answer Q85, option A; it confirms and narrows Q8 above):** Sign out ends the session in the app only. **It does not protect a phone shared with someone else:** the provider's session stays in the phone's browser, and Sign out does not end it. Entra shows its account picker for `prompt=select_account`; Keycloak 26.8 ignores that prompt, so the test realm's client `cousj-supabase` has a browser-flow override, the username and password form alone with no cookie step (`tools/keycloak/realm.ts`): the test login server always asks for the name and password. Seen on the local stack (`tools/keycloak/select-account.int.test.ts`): a second persona in the same browser is then refused by Keycloak ("You are already authenticated as different user … Please sign out first."), never signed in as the first, until the first persona's Keycloak session ends (Keycloak's logout page, or the browser's cookies cleared).
- **Changed Sat 28 Nov 2026, B08b (the student, after the finding above: "B on test server only"; it replaces Q85 A for the test server):** on the test login server (Keycloak: the development, e2e and staging builds) Sign out ends the session in the app, then opens Keycloak's end-session endpoint in the system browser's auth session, with `client_id` and `post_logout_redirect_uri` back to the app's scheme and no `id_token_hint` (the app holds none), so Keycloak asks for its "Yes, log out" confirm (iOS also shows the system alert first; unverified until the iOS lane); the next persona then gets a clean sign-in form and signs in as themselves (`tools/keycloak/select-account.int.test.ts`). Microsoft Entra (production) keeps the app-only sign-out, which does not protect a phone shared with someone else. Whatever the provider, when supabase-js cannot end the session (an expired access token whose refresh cannot reach GoTrue) the app deletes the stored key and ciphertext itself.

### 5.8 Session lifetimes and termination
| Item | Value | Enforced by |
|---|---|---|
| Access token | 1 h | Auth |
| Refresh token | single use with rotation (10 s reuse) | Auth [V] |
| Absolute session (mobile) | 30 days, then SSO again (silent if the Entra session is still valid) | Timebox `GOTRUE_SESSIONS_TIMEBOX=720h` (self-hosted in every deployed environment, section 01 §6.2) |
| Console | in-memory session; idle logout after 15 min and an absolute limit of 8 h (section 06 §4.4, which owns these values); every admin RPC requires an SSO in the same session within 8 h (`private.assert_recent_sso(interval '8 hours')`, called by `private.require_staff`) | client + server |
| Realtime | disconnects at token expiry unless the client calls `realtime.setAuth(newToken)` [V, 09 §1.4] | Realtime |
| Suspension | RPCs refuse at once (live `account_status` check); sessions ended by `private.end_user_sessions(user_id)` inside the sanction's transaction (deletes the user's `auth.sessions` rows, so the next refresh fails; *as built Wed 23 Dec 2026, B40; first written as `svc.end_user_sessions`*) | moderation RPC |
| Ban | as suspension; the member keeps a restricted session only for export, deletion and money withdrawal [03-domain-logic §1.2] | RPCs |
| Deletion | all sessions and the auth user deleted | `request_account_deletion()` ends the sessions; `svc.delete_account` deletes the auth user (B43) |
| Documentation | ASVS 7.1.1: these values and their reasons appear in dossier §4 | — |

### 5.9 Step-up re-authentication
- Needed for: account deletion, withdrawal (extra 6), `admin_grant_role` / `admin_revoke_role`, ban and unban, wallet adjustments, changes to wallet limits or the kill switch, and changes to `auth.*` settings.
- Mechanism: the app runs the SSO flow again with `queryParams: { prompt: 'login' }` [I: Entra and Keycloak both honour `prompt=login`], which creates a new session. The RPC calls `private.assert_recent_sso(p_max interval)`: it reads `session_sso.sso_at` for the caller's current `session_id` (from `auth.jwt()`) and `user_id`, and passes only if `now() − sso_at ≤ p_max` (`wallet.step_up_max_age` = 10 min) [03-domain-logic §1.6]; otherwise it raises `reauth_required` (401). Binding the check to the session means an SSO on one device never satisfies a step-up on another. A daily job deletes `session_sso` rows whose session no longer exists in `auth.sessions`.
- **One rule (added Wed 7 Oct 2026, ADD-AUTH):** this is the only step-up check, for the app and the console. 05 §6.13 (an `amr` timestamp under 5 minutes) and 03 §4.10 (an `amr` entry under 10 minutes) now point here; index OQ-SP-4 and 03 OQ-3 are withdrawn.
- ASVS 6.8.4: we do not rely on an MFA claim from the IdP; the dossier states that MFA strength is USJ's Entra policy [U].

### 5.10 First run: attestations and consents
- Before any feature: the **18+ attestation** (`attestations.kind = 'age_18_plus'`) and acceptance of the **charter** and the **privacy notice** (`consents` rows with `purpose` `charter` and `privacy_notice`, 02 `consent_purpose`, with their versions). The server gate asks nothing else; the app then asks for the **faculty** and campus (S0-124b, 16 Oct 2026, replacing S0-20), and the **member role** is not an onboarding condition (taken from the sign-in when present, S0-19, OQ-S13; 03 §1.2 already requires neither). Texts in §20.8.
- Before publishing a trip: the **driver attestation** (`attestations.kind = 'driver_licence_insurance'`): "I hold a valid driving licence and valid insurance for the car I drive." No document or number is stored. With it, the **`live_location` consent** (`live_location@v2`, §20.8): sharing the live position during each trip the driver drives is a condition of offering rides, in either direction (amended Thu 8 Oct 2026, S0-58).
- Each attestation row stores `user_id`, `kind`, `text_version`, `attested_at`, `withdrawn_at`. A new text version re-asks at next start. Withdrawing the driver attestation blocks publishing; future trips must be cancelled under the normal rules. Withdrawing the `live_location` consent also blocks publishing; a published trip not yet started asks for it again at Start trip, and if the driver declines, the trip still runs without sharing and with no penalty (§8 L-1; S0-58).
- *Amended Sat 28 Nov 2026 (B24 part b, review round 1):* in v1 the 18+ wording is never re-asked: there is only `age_18_plus@v1`, and `get_my_account_state`'s `age_confirmed` reads any live 18+ attestation, whatever its wording (its `driver_attested` checks the current wording). A future `age_18_plus@v2` needs `confirm_age_18` to close the older row and insert the new one, as `attest_driver` does, before `age_confirmed` checks the wording; part a's `on conflict do nothing` would otherwise lock every member out.

### 5.11 Leavers and deactivated accounts
- When USJ disables an account, Entra refuses the next SSO; the 30-day absolute session guarantees a re-SSO within 30 days (AC-23). An admin can end a member's sessions at once (§5.8).
- No Graph permission is requested, so there is no directory sync in v1; the dossier states this and offers the optional STI-run "disabled accounts" check as a roadmap item.

### 5.12 Acceptance checks (identity)
1. PT-AUTH-01/02 fail as expected on every environment (sign-up with an e-mail and anonymous sign-in both refused).
2. All T-HOOK tests green; the Entra-shaped fixture passes both hooks (the Keycloak mock never exercises the Azure parser, so this fixture is the only automated proof until a real Entra sign-in) [V, PLAN F1].
3. A Keycloak persona signs in on Android through the system browser with PKCE; the JWT carries `app_status` and no role claim; editing `user_metadata` changes nothing.
4. A foreign-tenant, guest, look-alike-domain and unverified-domain fixture are all refused; the refusal shows only the generic message.
5. A replayed refresh token after logout is refused; a session older than 30 days must SSO again; step-up actions refuse a stale session.
6. `config-check` is green for local, staging and production profiles.

### 5.13 Spikes this section depends on (P1.2, before the sign-in PR is merged)
| Spike | Question | If the answer is no |
|---|---|---|
| S-AUTH-1 | (a) **Confirm** that GoTrue's built-in `keycloak` provider (v2.196.0) puts the five flat userinfo claims of 01 §8.2 at `identity_data.custom_claims.tid`, `.oid`, `.acct`, `.xms_edov` and `.roles`, exactly where the Azure parser puts Entra's [V, https://raw.githubusercontent.com/supabase/auth/master/internal/api/provider/keycloak.go], and that it sends no PKCE challenge to Keycloak; the sanitised dump becomes fixture T-HOOK-BUC-10 (amended Wed 7 Oct 2026, ADD-AUTH: the spike confirms rather than discovers) (b) Can the Custom Access Token hook insert `identity_links`, `session_sso` and `profiles` rows (first-login provisioning)? (c) Do SQL hooks return errors with the `{"error": {"http_code", "message"}}` shape? (d) Which fields does `/auth/v1/settings` expose for the config check? (e) Is `prompt=login` passed through to Entra and Keycloak by `signInWithOAuth` `queryParams`? | (a) fix the realm's mappers (type, claim JSON type, "Add to userinfo"), never the hooks; (b) a trigger on `auth.identities`; (c) raise-based errors per the docs; (d) check the config files only; (e) a fresh sign-out/sign-in for step-up |
| S-AUTH-2 | Does an `audit_log` row written inside a rejecting Before User Created hook survive? | `raise log` plus a daily rejection count |

---

## 6. Authorization model

### 6.1 Roles and statuses
| Kind | Values | Source | Rights |
|---|---|---|---|
| Member role (02 `profiles.badge`) | `student`, `teacher`, `psg` | USJ sign-in (§5.2); stored for console totals only (S0-37; OQ-S12 settled) | None of its own: every active member may ride; any member with the driver attestation may drive (APP-CONCEPT §2). **Never shown to members** (S0-19, S0-37): no member carries a role; the only mark is the earned "Verified" (S0-35). Staff see it only as aggregates on the console's Stats page, never per member (02 §6.1.1, 06 AC-20) |
| Verified mark (stored milestone, S0-35, S0-38) | shown or not shown (members receive the boolean `verified`) | Stored once: 02's `profiles.verified_at` is set by the transition that completes the member's first booking, or their first driven occurrence with at least one `completed` booking, and never cleared (03 DL-19 owns the rule, 02 §5.5 the column); no-shows, late cancellations, late arrivals, reports and sanctions never touch it; the column is not granted to `authenticated`, and member reads return only `verified` (true once `verified_at` is set) | None: a displayed fact, like the reliability counts; no policy, RPC guard, limit or search ranking reads it (V-1 ranks by detour and time) |
| Privilege | `moderator`, `admin` (admin implies moderator) | `user_roles`, granted only by `admin_grant_role` / `admin_revoke_role` (admin, step-up, reason, audited). The first admin is inserted by `infra/scripts/bootstrap-admin.sh` from the `tid` and `oid` STI passes to it (06 §5.7), never by e-mail and never by a UI (amended Wed 7 Oct 2026, ADD-AUTH) | Moderator: reports, warnings, suspensions, disputes. Admin: also bans, roles, settings, campuses, prices, wallet operations, audit log. **This is how the brief's « contrôle des droits d'accès selon les rôles » is met** (BR-02.2) |
| Account status | `active`, `suspended` (until a date), `banned`, `deleting` | `profile_private.account_status` (02) + `moderation_actions` | §6.7 |

### 6.2 Enforcement rules (binding for every migration)
| # | Rule |
|---|---|
| AZ-1 | Exposed schemas: `public` (client RPCs and RLS-protected reads) and `svc` (usage granted to `service_role` only) [03-domain-logic §1.1]. Everything else (`private`, `wallet`) is **not** exposed. `pg_graphql` is disabled [I, 05 S-02.1] |
| AZ-2 | RLS is enabled on **every** table in every schema, including `private` and `wallet` (defence in depth if a schema is ever exposed by mistake) |
| AZ-3 | `anon` has no grant on any app table, view or function; `public` pseudo-role has `EXECUTE` revoked on every function |
| AZ-4 | `authenticated` has **no** `INSERT/UPDATE/DELETE` on any app table. Every write is a `SECURITY DEFINER` RPC following the template of `03-domain-logic.md` §1.1 (`set search_path = ''`, caller from `(select auth.uid())`, explicit argument list, idempotency key) |
| AZ-5 | Views used by clients are `security_invoker = true` so the caller's RLS applies [I: Postgres 15+ feature]; Splinter lint `security_definer_view` = 0 |
| AZ-6 | Privileges are read live from `user_roles` in every policy and RPC (`private.has_role`), never from the JWT (ASVS 8.3.2) |
| AZ-7 | Policies never read `user_metadata`, e-mail, UPN or domain (Splinter 0015 = 0; Semgrep rule on migrations) |
| AZ-8 | Policies wrap `auth.uid()` as `(select auth.uid())`; helpers are `stable`, `security definer`, `set search_path = ''`, in `private` [I, 05 §6.3] |
| AZ-9 | Objects the caller may not see return `not_found` (404), including blocked relationships; the blocked member never learns about the block [03-domain-logic §1.3] |
| AZ-10 | Column-level privileges for fields that are stricter than their row: `vehicles.plate` is revoked from `authenticated` and served only by `get_trip_vehicle` (§6.3) |
| AZ-11 | PostgREST `max-rows` = 100 on every environment; production sets PostgREST `openapi-mode` to `disabled` (API docs not exposed, ASVS 13.4.5) [I: PostgREST setting; confirm the env name in the compose]; staging keeps OpenAPI readable only with the secret key for the ZAP API scan |
| AZ-12 | Search-type reads that must count against a limit are `VOLATILE` RPCs called by POST, so they run in a read-write transaction and can update `rate_limit_counters` [I: PostgREST calls non-volatile functions with GET/read-only transactions] |

### 6.3 Visibility rules per table
"Participant" = `private.is_trip_participant` [03-domain-logic §1.2]. "Ride context" is defined in §6.4. "Via RPC" means the rows are never readable directly by that group; a named RPC returns only the listed fields.

| Table | Schema | Direct SELECT (RLS) | Cross-user reads (RPC only) | Notes |
|---|---|---|---|---|
| `profiles` | public | self; members in a ride context (`full_name`, `faculty` only if the member added it, `photo_path` from extra 1; `badge` and `account_status` not granted to `authenticated`, S0-19, nor `verified_at`, S0-38) | search results embed the driver's or passenger's name and the `verified` boolean only (no faculty, no role: S0-19, S0-20); `get_person_card` adds the optional faculty (S0-36) | No list or search by name, ever. Moderators read through console RPCs (audited); the role reaches staff only there, as counts in `admin_stats()` (02 §6.1.1, 06 AC-20, S0-37). The Verified mark is the column `verified_at` (S0-38), not granted to `authenticated`: every ride-context read that shows a name carries only the boolean `verified`; staff also see the date it was earned, on the audited member detail (06 §9.5) |
| `profile_private` | public | self only | moderators/admins through audited console RPCs | Settings and private preferences; no phone, no DOB |
| `identity_links` (new) | private | none | hooks only | `tid`, `oid`, SSO timestamps |
| `user_roles` | public | self (to show "Moderator" in the menu) | admin console RPC | writes: `admin_grant_role` / `admin_revoke_role` only |
| `attestations` | public | self | none | — |
| `vehicles` | public | owner and ride context: `id`, `owner_id`, `vehicle_model_id`, `model_year`, `colour` (never the plate; X1-2, amended Fri 25 Dec 2026) | `get_trip_vehicle(trip_id)`: no plate until the caller's booking is accepted, full from acceptance to trip end + 1 h; the owner reads their own by `list_my_vehicles()` | extra 1 |
| `vehicle_models`, `campuses`, `places` | public | all authenticated | — | reference data |
| `trip_series` | public | its driver; standing passengers of that series (summary only) | never in search *(the table; amended Wed 23 Dec 2026: `get_trip` and `search_trips` carry `series_weekdays` of the trip's own active series through `private.series_weekdays`)* | the weekly rule reveals a routine |
| `trips` | public | participants; members with a pending or accepted `ride_request` on the trip | `search_trips` (published, future, within the horizon, driver active, not blocked either way) | no direct read for anyone else, so trips cannot be paged |
| `trip_stops` | public | driver and accepted passengers (with names); pending requesters and invitees (without names) *(Amended Sat 28 Nov 2026 (B31 part 1a, review round 2; decisions log): no row directly; the trip's ends through `get_trip` without legs or order, the other stops as V-9's areas)* | `search_trips` returns stop points **without names or identities** | exact coordinates nulled at trip + 30 days (§20.7) |
| `passenger_requests` | public | owner | `search_passenger_requests(trip_id)` for the driver of a matching published future trip; the inviting driver sees the pin of an invite they sent | ≤ 20 results; not blocked either way |
| `ride_requests` | public | the passenger and the trip's driver | — | kind `request` or `invite` |
| `bookings`, `series_bookings` | public | the passenger and the driver | — | — |
| `conversations`, `messages` | public | the two participants | moderators have no row access to these tables: they read `reports.evidence`, and the thread attached to a report through `admin_get_report_conversation` (reason, audit, 20 an hour; B40, Wed 23 Dec 2026) | read-only at trip + 24 h; purged at trip + 30 days unless held |
| `reports.evidence` (a column of `reports`, 02 §6.7.2) | public table, column not granted | none | `admin_get_report(report_id)` (06 §10) for any moderator, every read audited as `report.view` *(Amended Thu 17 Dec 2026, the student's decision; decisions log: any moderator, not only the assigned one; a party to the report never reads it, 06 R-11)*; its `photo_path` also through `admin_get_report_photo` while the report is open *(as built Sun 27 Dec 2026, B59)* | frozen copy made when the report is filed |
| `notifications` | public | recipient | — | — |
| `notification_outbox` | private | none | the dispatcher (service) | — |
| `push_tokens` | public | none (write-only via `register_push_token` / `unregister_push_token`) | the dispatcher | tokens are credentials: never readable by clients |
| `blocks` | public | the blocker only | — | the blocked member never sees it |
| `reports` | public | reporter (own reports, status only) | moderators via console RPCs | the reported member never sees the reporter |
| `moderation_actions` | public | the subject (actions against them and the end date, never the internal reason or the moderator: 02 §6.7.3, 06 R-3) | moderators/admins | the ban hash lives in `private.banned_subjects.subject_hash` (02), never exposed; no action touches the subject's Verified mark (S0-38), so other members never learn of an action from it |
| `consents` | public | self | admins (proof, audited) | append-only |
| `ratings` | public | nobody: no single rating is read (the student, 27 Dec 2026) | the caller's own from `get_my_rating_summary()` (average and tag counts after ≥ 3 revealed ratings); another member's grouped average (03 §3.14) comes with their person card, a search row's driver and a pending request's other member (B76) | double-blind (§13.5) |
| `reliability_events` | public | the subject | counts only: the caller's own from `get_my_rating_summary()`, another member's with their person card, in a ride context, with a search row's driver and a pending request's other member (B76) | raw events never shown to others; no mark, not even a `confirmed` no-show, removes the subject's Verified mark (S0-38) |
| `live_sessions` | public | the driver and the confirmed or boarded passengers of that trip while active, a passenger loses it once a block separates them from the driver, whichever of them blocked (no row, so no topic, start or expiry); the driver always reads their own session (student decision 17 Dec 2026, 02 §6.10.1) | staff, as dispute metadata only, through `admin_get_dispute` (02 §6.10.1) | metadata only; the topic id is a secret for others |
| `arrival_events` | public | the driver and the passenger of the booking | moderators in a dispute (console RPC, audited) | evidence buckets only (§12.3) |
| `disputes` | public | the parties | moderators | — |
| `fuel_prices`, `electricity_prices` | public | approved rows to all authenticated | pending rows: admins | writes: admin RPCs |
| `pricing_settings` | public | every version, without `full_cost_usd_per_km`, `full_cost_source`, `created_by` and `reason` (02 §6.11.6) | admins | writes: `admin_publish_pricing_settings` (audited, reason) |
| `app_settings` | public | rows flagged `public = true` | admins | writes: `admin_update_settings` (audited, reason) |
| `wallet_accounts`, `wallet_ledger`, `wallet_holds`, `withdrawals` | wallet | none | `get_wallet_summary()`, `list_wallet_history(cursor)`, admin console RPCs | extra 6 (§10) |
| `wallet_provider_events` (new) | wallet | none | the webhook function | — |
| `audit_log` | private | none | `admin_list_audit(filters)` (06) (admin; the read itself is audited) | append-only |
| `rate_limit_counters`, `idempotency_keys` | private | none | RPCs | — |

### 6.4 Ride context
`private.in_ride_context(viewer uuid, subject uuid) returns boolean` is true when, and only when, neither has blocked the other and at least one holds:
1. one is the driver of a trip on which the other has a `ride_request` (any kind) that is pending or accepted, or a booking not cancelled more than 24 h ago;
2. they share a conversation that is not purged;
3. they are both on the same trip (driver or booking not cancelled more than 24 h ago).

Search results do not use this helper: the search RPC itself returns the few profile fields listed in §6.5 V-2 for the rows it returns. The helper is used for direct profile, vehicle and photo reads (trip page, requests list, chat header).

### 6.5 Open visibility inside USJ: the guard rails
APP-CONCEPT §2 decides that, before acceptance, a searching member sees the driver's full route and the exact stops, and that after acceptance everyone in the car sees every stop with names. These rules keep that usefulness while making the data hard to collect in bulk or to aim at one person:

| # | Rule |
|---|---|
| V-1 | `search_trips` needs an active member, an active campus (S0-30), a pickup pin inside that campus's service area (`trip.pin_distance_km`: 1–100 km from the campus [03-domain-logic §1.6]), a direction and a target time within the publish horizon. It returns only trips of that campus and direction, at most 20 trips, ranked (extra detour, then time fit, ±30 min). No pagination beyond the cap |
| V-2 | Per trip it returns: the driver's full name and the `verified` boolean (S0-35, S0-38: no date; no faculty, no role: S0-19, S0-20, S0-36; photo from extra 1; no car and no plate, X1-2, X1-11), the campus, the departure pin, the route polyline, the stops as points **with no names and no passenger identities**, the time promise, the free seats, the reliability counts and the grouped rating average (extra 4) and the price (extra 3). It never returns the weekly rule, the driver's other trips or any past trip *(amended Wed 23 Dec 2026, S0-58 and 05 M35: a row carries `series_weekdays`, the sorted weekdays of that trip's own active series, and nothing else of the series; the rule itself, its times, pin and id, and the driver's other series stay unsent)* *S0-92 (Mon 12 Oct 2026): the stops come **snapped** by default (V-9).* *S0-95 (Tue 13 Oct 2026): as **areas** (V-9 `area`), not points.* |
| V-3 | `search_passenger_requests(p_trip_id)` works only for the driver of `p_trip_id`, a published future trip; it returns passenger pins that match the trip's campus, direction, the time window and the detour limit, at most 20, each with the pickup pin, the time needed, the note and the passenger's name with the `verified` boolean (APP-CONCEPT: names appear in requests and invites; S0-35, S0-38: no date; no faculty, no role) *S0-96 (Tue 13 Oct 2026, the student's choice V1): the passenger pins are returned as **areas** (V-9's `area` rule: 250 m, shifted centre, ≥ 100 m, merged) with the name and `verified`, never the exact point; the exact point goes to the driver whose invite the passenger accepts (V-4).* |
| V-4 | After acceptance, `get_trip(trip_id)` returns every stop with names to the driver and accepted passengers only |
| V-5 | Blocks exclude both members from each other's searches, pins, requests, invites and notifications, in both directions (§6.6) |
| V-6 | Trips and pins of suspended or banned members are not returned |
| V-7 | A trip leaves search at departure. Its stops stay visible to participants only; at trip + 30 days the exact stop and pin coordinates are nulled (the place, campus and km stay for statistics) |
| V-8 | **Pin hint:** when a driver places the departure pin or a passenger places a pickup pin, the app shows the hint (§20.8) and offers up to three nearby named `places` (public corners, landmarks) as one-tap alternatives |
| V-9 | **Admin switches** (no code change needed if USJ wants a stricter policy): `visibility.stops_before_acceptance` and `visibility.departure_pin_before_acceptance` ∈ `exact` (default, APP-CONCEPT) or `snapped` (nearest curated place within 1 km, else a deterministic ~500 m grid snap, so repeated queries cannot be averaged [V, 05 §4.3, 07 A.4 #6]) *S0-92 (Mon 12 Oct 2026, the student's decision on the S6-Pin board): `visibility.stops_before_acceptance` now defaults to `snapped`; `visibility.departure_pin_before_acceptance` stays `exact` until section 7 decides it.* *S0-95 (Tue 13 Oct 2026): a third mode, `area`, becomes the default for `visibility.stops_before_acceptance` (replacing S0-92's `snapped`): each stop as a circle of 250 m radius with a per-stop shifted centre (the real point inside, never at the centre; deterministic, so repeats cannot be averaged), radii shrinking to half the distance between close stops but never below 100 m, and stops still overlapping merged into one area with a count; exact points to participants only (V-4).* *S0-100 (Tue 13 Oct 2026, the student's choice V2 on the S7-Route board): `visibility.departure_pin_before_acceptance` stays `exact` (the route polyline whole); the driver's start marker is drawn larger (28 dp, 07).* *As built Sat 28 Nov 2026 (B30 part 1a; decisions log): `visibility.departure_pin_before_acceptance` accepts only `exact` until part 1b builds `snapped`, so the switch never claims a protection the server does not give; whether 1b builds it is the student's (doc item 19).* *As built Sat 28 Nov 2026 (B30 part 1b, review round 1 and its council; decisions log; the change of the area rule waits for the student, doc item 19 (j)): `private.stop_view` builds the three stop modes. `area`: an area is the grid cell of 0.00225° latitude by 0.0027° longitude (about 250 m) a stop falls in, one per cell and kind with the count of its stops, its centre the cell's centre moved 20–60 m at an angle, both read from md5 of the cell's two numbers (never a stop's), its radius always 250 m, so the same point gives the same circle on every trip and no other stop ever moves it; the centre depends on the cell only, so it may by chance fall on a rider's pin, which reveals nothing; S0-95's "never at the centre" is no longer a guarantee (review round 2); stops in one cell are one area, and nothing merges across cells. `snapped`: the nearest active place within 1 km, else the grid point of 0.0045° by 0.0054° (about 500 m). `exact`: the point. Each carries the locality of the nearest active place within 5 km (the student's, doc item 19 (g)), never a typed label. The departure pin stays `exact` (the whole route shows it, S0-100); cutting the route inside each area waits for the student (doc item 19).* *Amended Tue 8 Dec 2026 (B30 part 1b, the student's Q33 of Tue 8 Dec 2026 and its council; decisions log; the meaning of "quiet", the busy towns and the circle size wait for the student): `area` now follows Q33 (searchers see a circle of at least 200 m, larger in quiet areas, never centred on the pin, its size changing at most monthly and only growing). The coarse cell (0.0074° × 0.0090°, at least 820 m a side between 33.05 and 34.70 N) is **busy** when its middle lies in a fixed box (Beirut to Jounieh 33.80–34.02 N, 35.46–35.66 E; Tripoli 34.38–34.47 N, 35.78–35.87 E; Saida 33.53–33.59 N, 35.35–35.41 E; Zahlé 33.82–33.87 N, 35.87–35.94 E), else **quiet**; a busy stop's cell is 0.0037° × 0.0045° (at least 410 m a side, four to a coarse cell), a quiet stop's the coarse cell. **The cell is public** (a searcher can work it out from the centre) and it is the protection: it always holds a 200 m disc. The centre lies 26 m outside the cell, past the middle of the edge md5 of the level and cell picks, at 6 decimals, so every stop of the area is at least 26 m from it and no stored pin is ever on it; the radius is 500 m (busy) or 1,000 m (quiet). Nothing in `stop_view` reads a clock, a setting or a member table, so a size never changes at run time; a later migration may only remove a busy box or move to a coarser grid made of whole old cells with no smaller radius (every new area then holds the old one), at most once a Beirut calendar month, reviewed as critical. Every later area view (S0-96's request areas, V-3) reuses this rule.* |
| V-10 | **Monitoring:** per-member daily counts of searches (counts only, never the coordinates); above `limits.search_flag_per_day` (default 150) the member appears on the console's security page for a moderator to look at. *As built Wed 23 Dec 2026 (B50, database part; decisions log):* no new table: `search_trips` and `search_passenger_requests` already count their calls per member and Beirut day in `private.rate_limit_counters` (action, member, day, hits; no search text, place or coordinate), and `admin_list_search_flags(p_day)` reads them for a moderator or admin with MFA: the members strictly above the threshold on that day (default today, at most 2 days back, since the counters are purged 48 hours after their day), both kinds of search added, most first, at most 50 with a total, the caller left out (06 R-11). The console page that shows it is `/search-flags` (built Thu 31 Dec 2026; 06 §9). *As built Fri 25 Dec 2026 (review of the pull request):* each answered read is one audit row, `search_flag.view`, holding the day and the ids it listed (kept 12 months with the rest of the audit log), and the member's data export names it among who accessed their data; the setting's minimum is 50 (06 AC-16). |

### 6.6 Blocks
- `block_user(p_user_id)`: allowed against any member the caller has met in a ride context or seen in a search result (the RPC checks a recent-contact or ride-context relation so a block cannot be used to probe whether an id exists; otherwise `not_found`).
- Effects, immediately and in both directions: hidden from searches and pin results; pending requests and invites between them withdrawn; shared future bookings cancelled as **system** cancellations (no fee, no mark), logged for moderators [03-domain-logic DL-9]; the conversation becomes read-only for both; live topics restarted without the blocked member; no notification about the other member.
- Unblocking restores visibility only; nothing cancelled comes back.
- Tests T-BLK-01..06: search, pins, request, invite, chat send, live join, each in both directions.

### 6.7 Suspension and ban effects
| Capability | Active | Suspended (7 or 30 days) | Banned |
|---|---|---|---|
| Search, publish, request, invite, chat send | yes | no (`account_inactive`) | no |
| Finish a trip already in progress (arrival calls) | yes | yes | yes [03-domain-logic §1.2] |
| Read own data, privacy centre, export, delete | yes | yes (APP-CONCEPT §2) | yes (rights cannot be waived; Law 81 Art. 85 [V, 05 §4.1]) |
| Withdraw money (extra 6) | yes | yes | yes |
| Contest a penalty on a past booking | yes | yes | yes |
| Upcoming trips and bookings | — | cancelled by the system on suspension, passengers refunded in full, no marks for the passengers; the moderation action is the record | same |
| Sessions | — | ended at once | ended at once; a restricted session is allowed for the rights above |

### 6.8 Realtime authorization
Realtime runs with **private channels only** ("allow public access" off) and RLS policies on `realtime.messages` using `realtime.topic()` and `extension` [V, 05 V.1 #39]. Policies are OR-combined, so **each policy checks its own topic prefix** [V/I, 09 §3.2].

| Topic | Who may receive (SELECT) | Who may send (INSERT) | Payload |
|---|---|---|---|
| `user:<uid>` | that user | nobody (server sends) | status changes, inbox badge: ids and states only |
| `trip:<trip_id>` | participants | nobody (server sends) | trip status, ETA refresh signal: ids and states only |
| `conversation:<conversation_id>` | the two participants while the conversation is not purged | nobody (server sends after `send_message`) | the new message id; the body is fetched under RLS |
| `live:<session_uuid>` (core since S0-58) | confirmed or boarded passengers of that trip while the session is active, and no block separates them from the driver (`private.rls_live_topic`) | the trip's driver while the session is active | section 04 §5.4 payload v2 `{v, seq, ts, status, lat, lng, acc, hdg, eta}`, whose `eta` carries every remaining stop's ETA (`eta.stops`, at most 4) (no coordinates while `starting`) (§8) |

- Presence is not used (no presence policy).
- Database-originated broadcasts are stored in `realtime.messages` for up to 4 days [V, 09 §3.1], which is why they carry only ids and states, never message bodies or coordinates.
- Topic ids that are not UUIDs of the right object are refused by the regex in each policy.

### 6.9 Storage authorization (extra 1)
- Bucket `avatars` (**private**; v1 has no car photos, so no `vehicle-photos` bucket, 01 §11 and 02 §7.3); no client `INSERT/UPDATE/DELETE` policy on `storage.objects`.
- Uploads go through the Edge Function `media-upload` (JWT verified; a `multipart/form-data` body with one file part that has a filename, the only body form it accepts; JPEG only, the one format the app sends (05 M45), checked by magic bytes (amended Wed 7 Oct 2026, ADD-SEC-RECON: PNG dropped, one format everywhere, 01 §11); ≤ 2 MB; ≤ 1024 px a side (review-log X1-8), baseline only; re-encoded to drop EXIF, GPS and other metadata; written with the service key to `<bucket>/<uid>/<uuid>.jpg`; the previous object deleted). ASVS 14.2.8.
- Reads: the Edge Function `get-media-url` (02 §7.3) returns a signed URL valid 10 minutes, only to the owner or a member in a ride context with the owner. *As built Sun 27 Dec 2026 (B59):* and to staff for the photo an open report kept (06 §9.3, audited).
- Tests PT-STO-01..03: list the bucket, fetch another member's photo without a signed URL, upload a JPEG with GPS EXIF then download it and check that no GPS tag remains (exiftool).

### 6.10 Permission matrix (actions)
✅ allowed · 🔒 conditional · ❌ denied

| Action | Member | Driver of the trip | Accepted passenger | Moderator | Admin |
|---|---|---|---|---|---|
| Search trips / see open routes and unnamed stops | ✅ (V-1..V-6) | ✅ | ✅ | ✅ as a member | ✅ as a member |
| See passenger pins | ❌ | 🔒 own published trip, matching (V-3) | ❌ | ❌ | ❌ |
| Publish, edit, cancel a trip | 🔒 driver attestation | ✅ own | ❌ | ❌ (can suspend) | ❌ (can suspend) |
| Request a seat / accept an invite | ✅ not own trip, not blocked, within limits | ❌ | — | ✅ as a member | ✅ as a member |
| Invite a passenger | ❌ | ✅ own trip, limits | ❌ | ❌ | ❌ |
| Accept or decline a request | ❌ | ✅ | ❌ | ❌ | ❌ |
| See stops with names | ❌ | ✅ | ✅ | ❌ | ❌ |
| Chat | ❌ | ✅ with each accepted passenger | ✅ with the driver | 🔒 evidence snapshot of an assigned report | 🔒 same |
| See the driver's live position | ❌ | ✅ own | ✅ while the session runs | ❌ | ❌ |
| Mark « Absent », report "driver didn't come", contest | ❌ | 🔒 rules §12 | 🔒 rules §12 | — | — |
| Rate | ❌ | 🔒 after arrival, 7 days | 🔒 same | ❌ | ❌ |
| Report, block | ✅ | ✅ | ✅ | ✅ | ✅ |
| Review reports, warn, suspend | ❌ | ❌ | ❌ | ✅ | ✅ |
| Resolve disputes (release, refund, split) | ❌ | ❌ | ❌ | ✅ (reason) | ✅ |
| Ban, unban | ❌ | ❌ | ❌ | ❌ [DL-10] | ✅ (step-up, reason) |
| Grant or remove roles | ❌ | ❌ | ❌ | ❌ | ✅ (step-up, reason; cannot remove the last admin) |
| Approve fuel/electricity prices, edit pricing and settings | ❌ | ❌ | ❌ | ❌ | ✅ (reason) |
| Wallet adjustments, kill switch | ❌ | ❌ | ❌ | ❌ | ✅ (step-up, reason; second admin above US$20) |
| Read the audit log | ❌ | ❌ | ❌ | ❌ | ✅ (the read is audited) |
| See another member's wallet | ❌ | ❌ | ❌ | ❌ | 🔒 in a dispute or a blocked release, audited |

---

## 7. RLS and authorization test strategy (the CI gate)

### 7.1 Personas (seeded by `supabase/tests/fixtures/personas.sql`, fictitious)
| Persona | State |
|---|---|
| `anon` | no session |
| `U-DRV` | driver of trip **T1** (to CST, published, tomorrow 07:30), owns vehicle **V1**, driver of series **S1**; driver of the past trips **T0** and **T3**, each with a `completed` booking, and **T4**, whose only booking is U-PAST's `no_show` **B4** (02 §12.1, identity rules): shows the Verified mark, set by his first drive with a `completed` booking (T4 alone would earn nothing, S0-38) |
| `U-ACC` | accepted passenger of T1 (booking **B1**, standing booking on S1), conversation **C1** with U-DRV; `completed` booking **B3** on T3 (identity rules): shows the Verified mark |
| `U-REQ` | pending `ride_request` (kind `request`) on T1; no completed trip, so no Verified mark: the new member of the Verified tests, like every persona without a completed trip (S0-38) |
| `U-INV` | pending invite from U-DRV on T1; owner of passenger pin **R1** |
| `U-PIN` | owner of passenger pin **R2** matching T1, no relation to U-DRV |
| `U-UNR` | unrelated active member |
| `U-BLK` | blocked by U-DRV; owner of pin **R3** matching T1 |
| `U-SUS` | suspended member (action **MA1**, dated after T0) with a `completed` past booking on T0 (identity rules): keeps the Verified mark that T0 set, since a suspension never removes it (S0-38); while suspended U-SUS is in no search and has no upcoming trip (§6.7) |
| `U-PAST` | passenger of past trip **T0** (arrived 3 days ago; `completed` booking), conversation **C0** (read-only); then the `no_show` booking **B4** on T4, whose mark **RE1** is `confirmed` (identity rules): shows the Verified mark that T0 set; RE1 does not remove it (S0-38) |
| `U-CXL` | passenger whose booking on T1 was cancelled 1 h ago |
| `U-NEW` | signed in, not onboarded (no 18+ attestation yet) (added by section 02 §12.1) |
| `U-BAN` | banned, with a `banned_subjects` row (added by section 02 §12.1) |
| `MOD` | moderator, assigned report **RP1** on C1 |
| `ADM` | admin |
| `svc` | `service_role`, only for `svc.*` tests |

### 7.2 The matrix file
`security/rls-matrix.yaml` is the single source; the generator `security/rls-gen.ts` writes `supabase/tests/rls/<table>.test.sql` and the dossier table.

```yaml
version: 1
defaults:
  deny_writes: true          # every persona: insert/update/delete on every app table must fail with 42501
tables:
  public.trips:
    rls: required
    select:
      T1: [U-DRV, U-ACC, U-REQ, U-INV, U-CXL]      # everyone else: 0 rows
      T0: [U-PAST]
  public.trip_stops:
    select:
      T1.stops_named:   [U-DRV, U-ACC]
      T1.stops_unnamed: [U-REQ, U-INV]
  public.vehicles:
    select:
      V1: [U-DRV, U-ACC, U-REQ, U-INV]
    columns:
      plate: {select: []}                           # no client role: permission denied on the column (X1-2)
  public.messages:
    select:
      C1: [U-DRV, U-ACC]
    rpc:
      send_message(C1): {allow: [U-DRV, U-ACC], deny: {U-BLK: not_found, U-UNR: not_found, MOD: not_found}}
rpcs:
  search_trips:              {allow: [members], deny: {anon: 401, U-SUS: account_inactive}, excludes_for: {U-BLK: [T1]}}
  search_passenger_requests(T1): {allow: [U-DRV], returns_for: {U-DRV: [R1, R2]}, never_returns: [R3]}
  admin_grant_role:          {allow: [ADM], deny: {MOD: forbidden, U-UNR: forbidden}}
  admin_revoke_role:         {allow: [ADM], deny: {MOD: forbidden, U-UNR: forbidden}}
realtime:
  "live:<S_T1>": {receive: [U-ACC], send: [U-DRV]}
  "conversation:<C1>":   {receive: [U-DRV, U-ACC]}
```

*Amended Thu 12 Nov 2026 (B10, the student's decision; `docs/decisions-log.md`): the RPC rows live in their own file, `security/rpc-matrix.yaml`, and both files take a concrete form the generator can run. In `rls-matrix.yaml`, each selector has a predicate under `rows` (`:uid` is the acting persona's account id); a persona listed under the selector reads every one of those rows, any other reads none (or is refused, 42501), and one generated check per selector proves that its predicate matches a fixture row for at least one persona. Corrected Thu 12 Nov 2026 (B10 pass 2, `/code-review high`): that check guards the selector, not each persona, so one generated check per allowed persona also proves that the persona's own predicate matches a fixture row, unless the selector's `empty` list names the persona because it legitimately owns none (`user_roles` for a member who is not staff), and then the check proves that it owns none; an allowed read passes on "0 of 0" only for a persona listed under `empty`, and that is asserted. In `rpc-matrix.yaml`, each RPC has a `call` (`:<persona>` is a persona's account id), `allow`, `deny` with the exact code, and `others`, the code every persona the row does not list gets (required; a design 03 §1.3 code or an SQLSTATE); `<persona>_stale_sso` is that persona with an SSO older than the step-up window (§5.9). The `rules` rows (self, reason, last admin …) need a set-up each and stay hand-written pgTAP:*

```yaml
# security/rls-matrix.yaml
tables:
  public.profiles:
    rls: required
    rows:
      own_row: 'id = :uid'
      another_member: 'id <> :uid'
    select:
      own_row: [members]
      another_member: []
# security/rpc-matrix.yaml
rpcs:
  admin_grant_role:
    call: "public.admin_grant_role(:U-UNR, 'moderator', 'matrix check of the grant')"
    allow: [ADM]
    deny: {anon: '42501', MOD: forbidden, ADM_stale_sso: reauth_required, svc: '42501'}
    others: forbidden
```

### 7.3 pgTAP pattern
Supabase recommends the `basejump-supabase_test_helpers` package (`tests.create_supabase_user`, `tests.authenticate_as`, `tests.rls_enabled`) [V, Supabase advanced pgTAP guide].

```sql
-- Fixture ids are fixed UUID constants defined once in supabase/tests/fixtures/personas.sql
-- (T1 = '10000000-0000-4000-8000-000000000001', B1 = '20000000-0000-4000-8000-000000000001',
--  C1 = '30000000-0000-4000-8000-000000000001'); the generator inlines them.
begin;
select plan(4);
select tests.authenticate_as('u-unr');
select is_empty($$ select 1 from public.trips where id = '10000000-0000-4000-8000-000000000001' $$,
                'U-UNR cannot read T1 directly');
select throws_ok($$ update public.bookings set status = 'accepted'
                    where id = '20000000-0000-4000-8000-000000000001' $$,
                 '42501', null, 'no direct write on bookings');
select tests.authenticate_as('u-blk');
select is_empty($$ select 1 from private.test_search_near_t1() s          -- wraps public.search_trips with
                   where s.trip_id = '10000000-0000-4000-8000-000000000001' $$,  -- the fixture pin and time
                'a blocked member never sees T1 in search');
select tests.authenticate_as('mod');
select is_empty($$ select 1 from public.messages
                   where conversation_id = '30000000-0000-4000-8000-000000000001' $$,
                'moderators never read live messages');
select * from finish();
rollback;
```
(`search_trips`' exact signature is owned by `03-domain-logic.md` §4; the test wrapper keeps the matrix tests independent of it.)

*Amended Thu 12 Nov 2026 (B10, the student's decision; `docs/decisions-log.md`): the basejump package is not installed. The helpers are our own SQL under basejump's names (`tests.authenticate_as`, `tests.rls_enabled`, plus `tests.call_as`, `tests.check_select`, `tests.selector_has_rows`, `tests.write_sql`, `tests.no_privilege`, `tests.no_write_privilege`) in `supabase/tests/fixtures/helpers.sql`: no new dependency. They and the persona rows are created inside each test file's transaction and roll back with it, so schema `tests` never persists; `security/config-check.ts` checks that it is absent.*

### 7.4 What the suite covers
| Layer | Coverage rule |
|---|---|
| Tables | every table in `public`, `svc`, `private`, `wallet` × every persona × `select/insert/update/delete`; RLS enabled on 100 % (`tests.rls_enabled` per schema) |
| Columns | every column-level restriction (`vehicles.plate`) |
| RPCs | every function in `public` and `svc` × personas: allowed, or the exact error code; `anon` cannot execute any (`03-domain-logic.md` T-SEC-2) |
| Hooks | §5.5 fixtures |
| Realtime | a supabase-js integration test per topic kind (join as each persona; expect join refused or no message), including after a roster change and after a block |
| Storage | integration tests: list, direct fetch, signed-URL scope |
| Retention jobs | back-dated fixtures, the clock passed as `p_now` |
| HTTP surface | a Vitest suite calling PostgREST with persona JWTs minted by a test helper **on the local stack only** (never on staging), to catch grant and exposure mistakes pgTAP cannot see (e.g. a view in `public` without `security_invoker`) |

### 7.5 Proving the harness works
- **Canary:** a CI job applies a test-only migration that gives `private.canary` a deliberately wrong policy, runs the suite and **must fail**; the main job must pass. Both runs are linked in the step's PR [V, PLAN G2]. *Amended Fri 27 Nov 2026 (B02a): the canary is a step of the `db` job, run after the main pgTAP run on the same database (09 §5.2); the step passes only when its own pgTAP run fails on the canary's file alone.* *Amended Thu 24 Dec 2026 (landing speed): the canary is a step of the `integration` job, run after `int:test` on the database that suite wrote to; the main pgTAP run is in the `db` job, on a database of its own (09 §5.2).* *Amended Tue 10 Nov 2026 (S0-163): the canary stays a CI job. For B10, the failing canary run and the passing main run are local runs whose outputs are pasted in the step record (09 §4.3), not links in the PR; no pull request is opened only to show the failing run.*
- **Coverage checks** (`security/matrix-coverage.ts`): fail if a table, column restriction, `public`/`svc` function or Realtime topic prefix exists in the database but not in `rls-matrix.yaml` / `rpc-matrix.yaml`, or the reverse.
- **Splinter** (the SQL behind Supabase's advisors, run against the local stack after `supabase db reset`) [V, splinter repo]: 0 ERROR; every WARN either fixed or listed with a reason in `security/splinter-allow.yaml`.

### 7.6 CI gate
Job `db` on every PR: `supabase start` → `supabase db reset` → `supabase test db` → Splinter → coverage checks → the HTTP suite. It is a **required status check** on `main`; the student cannot merge a red run, and Claude never merges (*amended since 9 Dec 2026: Claude merges every PR itself under `CLAUDE.md` step 10*). Target runtime under 6 minutes [PLAN G2]. *Amended Thu 24 Dec 2026: the HTTP suite and the canary are in the `integration` job, beside `db`; `ci-ok`, the required check, needs both.*


---

## 8. Live location (core since S0-58; was extra 2)

APP-CONCEPT: the driver's live position is shown on the in-app map to everyone in the trip, from T−15 to arrival; positions are never stored; late arrival at a campus is measured from the car reaching the geofence of the trip's campus (any USJ campus since the campus update of 2 Oct 2026).

**Core since Thu 8 Oct 2026 (S0-58):** the driver's live position is shared with the trip's booked passengers from the driver's Start trip until the trip ends, in the core app (sessions and sharing in B38a; live ETAs and the passengers' pickup range in B38b; arrival detection and the late-arrival marks in B38c), as a condition of offering rides in both directions. There is no Stop or Pause button during a trip. Positions are still never stored: no coordinate column, no trail, no logging, no third party (the self-hosted Realtime only). `features.live_location` stays as the core privacy kill switch, ON from B38a: the one stated exception to "Core never branches on flags" (05 §4.5). The legal basis is in §20.3, the DPIA note in §20.12.

### 8.1 Controls
| # | Control | Source |
|---|---|---|
| L-1 | Sharing starts **only** from the driver's **Start trip** tap in the app (foreground), with a current `consents('live_location')` version. That consent (`live_location@v2`, §20.8) is a condition of publishing any trip in either direction: it is taken with the disclosure sheet at the first publish and after a new version; withdrawing it blocks future publishes, and a published trip not yet started asks again at Start trip (amended Thu 8 Oct 2026, S0-58). `start_live_session(trip_id)` checks: caller is the driver; trip in a shareable state; `now() ≥ departure_at − 15 min` (`live.start_offset_s` 900; 03 §3.16, 04 §5.1–§5.2; else `live_not_open_yet`); returns `(session_id, expires_at)`. A push (the T−15 reminder) can only open the screen, never start sharing. If the driver never taps Start trip, declines the consent asked again at Start trip, refuses the OS permission or loses signal, the trip still runs without sharing: passengers see "Ride hasn't started yet", "Live location not shared for this trip" or "Last position 3 min ago", and no penalty follows (only the arrival promise counts) | [V, 09 §1.4, §2.1] |
| L-2 | Permissions: When-In-Use (iOS) / foreground location + a user-started foreground service of type `location` (Android). **No** `ACCESS_BACKGROUND_LOCATION`, no `requestBackgroundPermissionsAsync`, no OS geofencing API. CI guard fails the build on any of them | [V, 09 §0, §1.4] |
| L-3 | Transport: client Broadcast on the private topic `live:<session_uuid>` (122 random bits). Never "broadcast from database", never an `INSERT` into any table | [V, 09 §3.1] |
| L-4 | Minimisation: latitude/longitude rounded to 4 decimals, accuracy to 10 m, heading to 15°; no altitude, no speed; fixes with accuracy > 100 m are dropped; payload v2 of 04 §5.4 `{v, seq, ts, status, lat, lng, acc, hdg, eta}`, whose `eta` carries every remaining stop's ETA (`eta.stops`, at most 4) and the campus estimate; the stop ETAs reveal nothing new, since accepted passengers already see the stops (§6.10) (amended Thu 8 Oct 2026, S0-58; 04 owns the exact shape) | [I, 09 §3.3] |
| L-5 | Stop rules (amended Thu 8 Oct 2026, S0-58: no Stop or Pause button during a trip, so sharing ends only by these): the driver's « Arrivé » tap; the trip completes, is interrupted or is cancelled; **to the campus** (`to_campus`): the car reaches the geofence of the trip's campus (the core detector, B38c); **from the campus** (`from_campus`): the last passenger is dropped off, so the rest of the drive (usually to the driver's home) is never shared; **from the campus with nobody left** (amended Fri 25 Dec 2026, 03 §3.16): once no confirmed or boarded seat has a passenger who can watch (cancelled, marked absent, removed, blocked or suspended), the session ends as `roster_changed` and no new one opens; hard cap `expires_at = least(latest or planned arrival + 30 min, started_at + 2 h)` (02 §6.10.1), after which passengers see "Sharing ended (time limit)"; the privacy kill switch `features.live_location` turned off (every active session ends at once, `switched_off`, 06 §9.10); `private.job_stop_expired_live_sessions` (inside the `trip-tick` job, 03 §6) closes expired sessions every minute. Swiping the app away or a force-quit stops the task but not the session: it is a failure state like a lost signal (passengers see "Last position … ago"; no penalty), not a stop rule, and `app_closed` is not written in v1 (02 `live_end_reason`, 03 §3.16). Withdrawing the consent in the privacy centre during a trip applies from the next trip | [V, 09 §3.4; PLAN D63] |
| L-6 | A roster change (cancellation, removal, block) ends the session (`roster_changed`) and the driver's app restarts on a **new** UUID, because Realtime authorization is cached per connection; except from the campus with no passenger left who can watch, where sharing is over (L-5; amended Fri 25 Dec 2026, 03 §3.16) | [V, 09 §3.2] |
| L-7 | Nobody else receives positions: no moderator, admin or server subscriber; arrival is computed on the driver's phone and only the event and coarse evidence buckets are sent (§12.3) | [V, 12 §4.1] |
| L-8 | No coordinate in any log: OSRM's own access log off (it is reached only on the private Docker network, 01 §4 row 17; amended Wed 7 Oct 2026, ADD-SEC-RECON); Realtime log level `error` in production; Edge Functions never log bodies; the app keeps only the last fix in memory and never writes positions to storage | [V, 09 §3.5] |
| L-9 | Long sessions cross a token refresh: the location task refreshes the session and calls `realtime.setAuth` | [V, 09 §1.4] |
| L-10 | Passengers never share their own location in v1; they see a notice: "The driver's position is shown to you only for this trip. Don't record or share it." (also in the charter) | [V, 09 §3.6] |

### 8.2 `live_sessions` (metadata only)
`id uuid` (also the topic suffix), `trip_id`, `driver_id`, `started_at`, `expires_at`, `ended_at`, `end_reason` ∈ `driver_stop`, `trip_completed`, `trip_cancelled`, `last_dropoff`, `campus_reached`, `cap`, `app_closed`, `roster_changed`. One active session per trip (partial unique index). Readable by the driver and confirmed or boarded passengers while active, and a passenger no longer reads it once a block separates them from the driver, whichever of them blocked (`private.rls_can_read_live`; the driver always reads their own session, which their app needs to restart sharing); the Realtime join (`private.rls_live_topic`) keeps its own block check on top of `rls_can_watch_live`, which has none. **No coordinate column** in `live_sessions` or `arrival_events` (T-LIVE-SCHEMA: an `information_schema` query fails on any `geometry`/`geography` column or a name like `lat%`, `lng%`, `lon%`, `coord%`) [V, 12 §4.3]. Since S0-58 (Thu 8 Oct 2026) `live_sessions` is core, in 02's core migration group Core-DB-5 (B38a); with no Stop button, `driver_stop` and `app_closed` are not written in v1; 02 keeps both values in the enum for the fallback where sharing becomes optional again (02 `live_end_reason`, 03 §3.16).

### 8.3 Tests
| Test | Expected |
|---|---|
| PT-LIVE-01 | Join `live:<id>` as U-ACC while active → messages received; after `ended_at` → join refused |
| PT-LIVE-02 | Join as U-UNR, U-REQ, U-BLK, MOD, ADM, anon → refused |
| PT-LIVE-03 | Send on `live:<id>` as U-ACC → refused (only the driver sends) |
| PT-LIVE-04 | Cancel U-ACC's booking during a session → session ends, the new topic refuses U-ACC |
| PT-LIVE-05 | After a full Maestro trip, grep the database dump and the API, Postgres, Caddy and OSRM logs for the first four decimals of the route coordinates → 0 hits (staging is self-hosted, so no platform log exists outside ours) |
| PT-LIVE-06 | Merged `AndroidManifest.xml` contains no `ACCESS_BACKGROUND_LOCATION`; app source contains no background-permission or geofencing call |

---

## 9. Pins, requests, invites and chat (harassment and spam)

### 9.1 Passenger pins (`passenger_requests`)
- Created only by the owner through an RPC; pickup pin inside the service area; the time needed within the publish horizon; the pin hint is shown (V-8).
- Limits: `pin.max_open_per_passenger` = 5 [03-domain-logic §1.6]; `pin.max_created_per_day` = 10 (new).
- Visible only through `search_passenger_requests` for a matching trip's driver (V-3); expired pins disappear at the time needed and are deleted 7 days later (§20.7).
- A member can switch off "Drivers may invite me" (`profile_private.accept_invites`, default on, new); then their pins are no longer returned to drivers at all (a pin that nobody may act on should not be shown), drivers cannot send them invites, and they can still search and request rides themselves.

### 9.2 Requests and invites (`ride_requests`, kind `request` or `invite`)
| Control | Default | Key |
|---|---|---|
| Max pending requests per passenger | 5 | `request.max_pending_per_passenger` [03 §1.6] |
| Requests created per passenger per day | 20 | `request.max_created_per_day` [03 §1.6] |
| Max pending invites per trip | 8 | `invite.max_pending_per_trip` [03 §1.6] |
| Max pending invites per invited passenger (*as built Fri 18 Dec 2026, B32 part 3a; Claude's call*) | 5 | `invite.max_pending_per_passenger` (new) |
| Invites created per driver per day | 20 | `invite.max_created_per_day` (new) |
| One pending request or invite per (passenger, trip) | — | `duplicate_request` [03 §1.3] |
| After a decline, no new request or invite between the same two members | 7 days | `request.decline_cooldown_days` (new) |
| Note | ≤ 200 characters, plain text, trimmed, control characters removed, subject to the community-rules filter (§9.4) | `request.note_max_chars` [03 §1.6] |
| No request or invite within 15 min of departure (`request.expiry_before_departure`; student answer, 28 Sep 2026: was 60 min) | — | [03 DL-11] |
| Block and report on every request and invite card | — | §6.6, §13.2 |
| The invite RPC re-checks that the invitee's pin matches the trip (direction, time, detour); a driver cannot invite an arbitrary member id | — | `not_found` otherwise |

### 9.3 Chat
- 1:1 driver ↔ passenger, opened by the server when the driver accepts (APP-CONCEPT §2); no cold messages to anyone.
- Text ≤ 1,000 characters and ≤ 30 messages per minute per sender [03 §1.6]; ≤ 300 per day per sender (§14); quick replies carry a code (`at_pickup`, `running_5_late`, …; 02 list) that the penalty evidence can use (§12.2) without reading free text.
- No attachments, no images (APP-CONCEPT). Links are shown as plain text; tapping one shows the full host and asks for confirmation; only `https:` opens.
- A Lebanese mobile-number pattern in a draft shows the tip "You don't need to share your phone number: keep chatting here." Nothing is blocked (BR-06.2).
- Read-only a week (168 h) after the trip's window ends (S0-126; 2 h after a cancellation); purged 30 days after unless a report holds it; a block makes it read-only at once.
- Report on every message: the report freezes the message into `reports.evidence` (legal hold), with the 10 before and after only on the reporter's yes (03 §3.17; amended Thu 24 Dec 2026, B40).
- Push text is generic ("New message about your 07:30 trip"); the body never leaves the database except to the two participants' apps.

### 9.4 Community-rules filter (store requirement)
Apple 1.2 asks user-generated-content apps for a filtering method, reporting, blocking and a published contact [V, 07 B.1 #13]; Google Play asks for in-app reporting and, where users interact 1:1, blocking [V, Play UGC policy].
- A small admin-editable denylist (`moderation.denylist`, English, French and common Arabizi terms for slurs and threats) is checked server-side in `send_message` and on notes. A hit refuses the send with `invalid_input` (`rule: community_rules`) and increments a per-member counter; three hits in 24 h create an automatic report for a moderator.
- *As built Wed 23 Dec 2026 (B39; decisions log):* for `send_message`; ten hits in 24 h stop further free text (`rate_limited`), which bounds probing of the list through the public edge (it refuses a query string on `send_message`, and overwrites its `Accept`, which the function also checks against the types a client sends: the two ways found in which a caller could roll the count back); the report holds none of the refused text. Request and invite notes are checked the same way.
- The filter is a floor, not a judgment: moderators decide on reports.

---

## 10. Wallet (extra 6)

APP-CONCEPT: the in-app wallet is the only way to pay; top-up, balance, holds, history, withdrawal; limits at the legal maximum (US$3,000 balance, US$10,000 incoming a month, BD 13790 Art. 35) [V, 10 §1.3]; hold at acceptance, release on arrival after a short contest window; the demo uses a **MockWallet** with fictitious money and a « MODE TEST » banner; USJ never holds money.

### 10.1 Boundaries of the MockWallet
| # | Rule |
|---|---|
| W-1 | The MockWallet is a separate small service on the staging host (static hosted pages + a signed-event sender). Its pages show **scenario buttons only** (success, declined, pending, limit exceeded, payee rejects): **no card field, no bank-account field, no wallet-number field**, ever [V, 10 §4.11] |
| W-2 | `app_settings['wallet.provider'] = 'mock'` is refused by the config check in the production profile; the production build also refuses the mock unless `WALLET_ALLOW_MOCK=true` is set on purpose [V, 10 §4.11] |
| W-3 | The mock refuses any account not flagged `profiles.is_demo = true` (every seeded persona) (new) |
| W-4 | « MODE TEST — fictitious money » banner on every wallet screen and on the console's wallet pages; every amount suffixed "(test)"; receipts watermarked |
| W-5 | Seed credit per persona: "Test credit US$20.00 (fictitious)" |
| W-6 | Withdrawal destinations in mock mode are three fixed choices ("Whish (test)", "OMT (test)", "Bank (test)") with no account number; in production the licensed partner's hosted flow collects destination details, so our database never stores a bank or wallet number, only the partner's opaque references [V, 10 §0 #8] |

### 10.2 Architecture rules
- Only Edge Functions and `svc` / `SECURITY DEFINER` RPCs touch `wallet.*`; clients have **no DML** and no direct SELECT; they read `get_wallet_summary()` and `list_wallet_history(cursor)`.
- Business logic reads provider **capabilities**, never provider names (`WalletProvider` + `WalletCaps`) [V, 10 §4.2].
- Amounts are `bigint` minor units with a currency; never floats.
- The partner (in production) is the source of truth for money; our ledger mirrors it with trip-level detail [V, 10 §4.1].

### 10.3 Ledger integrity (`wallet_accounts`, `wallet_ledger`)
| Control | Implementation | Test |
|---|---|---|
| Double entry | Every journal's entries sum to 0 per currency (deferred constraint trigger) | T-WAL-01 (unbalanced insert fails) |
| No overdraft | `CHECK (balance_minor >= 0)` on member liability accounts (`available`, `held`, `withdraw_pending`) | T-WAL-02 |
| Append-only | `REVOKE UPDATE, DELETE, TRUNCATE` from every role but the owner, plus a trigger that raises on update or delete; corrections are new reversal journals | T-WAL-03 |
| Tamper evidence | Each ledger row stores `row_hash = sha256(prev_hash ‖ canonical row)`, set by a `BEFORE INSERT` trigger under a transaction advisory lock; a daily job verifies the chain and the invariants and writes a checkpoint (`wallet.ledger_checkpoint`, root hash) to `audit_log` [I] | T-WAL-04 (a row edited as owner breaks verification) |
| Daily invariants | Σ entries = 0; no liability account < 0; for each hold `released + returned ≤ held`; Σ active holds per payer = the payer's `held` balance [V, 10 §4.6] | T-WAL-05 |
| Idempotency | `client_request_id` on every client money call; `sha256(op ‖ entity_id ‖ seq)` on every provider call; one release journal per `(hold_id, 'release')` [V, 10 §4.5] | T-WAL-06 |

### 10.4 Double spend and concurrency
- Holds are placed inside the accept RPC; the wallet account rows are locked `FOR UPDATE` in ascending id order (level 8 of the global lock order, 03-domain-logic §1.8); `available ≥ amount` is checked after the lock; one active hold per booking occurrence (partial unique index).
- **T-WAL-RACE-01:** two concurrent accepts for two US$1.55 seats against a US$2.00 balance → exactly one hold. **T-WAL-RACE-02:** two concurrent withdrawals whose sum exceeds the balance → exactly one.

### 10.5 Limits
- Legal ceilings are read-only settings (`wallet.legal.*`); product values are validated `≤` legal in `admin_update_settings` [03 §1.6]. Checked at top-up (payer balance and monthly inflow), at release (payee balance and inflow: over the limit → `RELEASE_BLOCKED` for an admin), and at withdrawal.
- Top-up presets US$5 / 10 / 20, custom from US$1; withdrawal from US$1 (waived for the final withdrawal before account deletion, §20.11); paid trips per driver per day 2 (admin-configurable; confirmed by the student, 28 Sep 2026) [03 §1.6].

### 10.6 Provider events (webhooks)
- `wallet-webhook` is deployed without Supabase JWT verification, because a provider cannot send one; its only authentication is the signature [V, 08 §4.3].
- HMAC-SHA256 over the **raw** body with the shared secret, constant-time comparison; reject timestamps outside ±5 minutes; accept only the current signature scheme; two secrets may be active during a rotation.
- Dedupe on `(provider, event_id)` (unique in `wallet_provider_events`); return 2xx fast and process asynchronously; states only move forward; when an event is ambiguous, re-query the provider (`getOperation`) [V, 08 §4.3, 10 §4.2].
- A rejected signature writes `wallet.event_rejected` to `audit_log` (no payload body).

### 10.7 Fraud and collusion
| Threat | Controls |
|---|---|
| Collusive fake trips to move money | Both parties are named SSO members; prices are server-computed and small; every v1 trip has one USJ campus at one end (S0-30); 2 paid trips per driver per day (confirmed by the student, 28 Sep 2026); the legal inflow limit; **pair-frequency flag** (> 8 paid trips a month for the same pair with no other passenger → console flag); monthly driver-received flag; in production the licensed partner's AML duties [V, 10 §4.9] |
| Driver fakes « Arrivé » | Passenger contest window; plausibility flags; disputes (§12) |
| Passenger contests every ride | Contest rate per member on the console; above the threshold a moderator reviews |
| Account takeover → withdrawal | Step-up re-SSO ≤ 10 min for every withdrawal (§5.9) |
| Insider adjustment | §10.8 |

### 10.8 Admin money operations
- `admin_wallet_adjustment(...)` / `admin_approve_wallet_adjustment(...)` (03 §4.11, 06 §10): admin, step-up, reason ≥ 10 characters; creates a balanced journal, never edits one. Above `wallet.adjust_second_approval_minor` (default US$20.00 = 2000, new) it creates a pending `wallet_adjustments` row (new) that a **different** admin must approve (ASVS 2.3.5).
- Dispute resolutions (release, refund, split ≤ hold) by an **admin** when money is held (a moderator decides only disputes with no money held; 03 §4.11, 06 AC-9), with a mandatory reason [V, 12 §2.4].
- Kill switch `wallet.enabled = false`: every wallet RPC refuses with `wallet_disabled`; open holds are returned; withdrawals stay possible [03 DL-15].
- The console shows the day's adjustment total and the latest `wallet-invariants` result (reconciliation against a partner statement is a go-live item, critic pass).

### 10.9 Top-up and withdrawal flows (mock)
1. `start_topup(amount_minor, client_request_id)` → the Edge Function creates the operation and a **one-time opaque reference** (random, 128 bits, valid 10 minutes, single use).
2. The app opens the MockWallet page in the **system browser** (never a WebView) with that reference; the member's JWT never goes to the mock.
3. The member picks a scenario; the mock sends a signed event; the webhook credits the account; the app refreshes.
4. `start_withdrawal(amount_minor, destination_kind, client_request_id)` requires step-up; destination kinds are the three test choices of W-6.

### 10.10 Wallet tests
| Test | Expected |
|---|---|
| PT-WAL-01 | Any direct REST read or write on `wallet.*` as any persona → refused (schema not exposed) |
| PT-WAL-02 | `list_wallet_history` never returns another member's rows (swap ids, forge parameters) |
| PT-WAL-03 | A webhook with a bad signature, an old timestamp or another scheme → 401, audited, no state change |
| PT-WAL-04 | The same valid event replayed → processed once |
| PT-WAL-05 | Double tap on « Accept » and on « Withdraw » → one hold, one withdrawal |
| PT-WAL-06 | Kill switch on → every wallet RPC refuses; open holds returned; withdrawal still works |
| T-WAL-MOCK-01..03 | Production profile with `provider = mock` fails the config check; mock refuses a non-demo account; banner present on every wallet screen (Maestro) |

---

## 11. Pricing integrity (extra 3)

| # | Control | Source |
|---|---|---|
| PR-1 | The server computes every price (`private.seat_price`); no RPC accepts a price from the client except the driver's `price_override_minor`, which must be `≤` the computed price (else `invalid_input`); "free" is allowed | [V, 11 §2.7; 03 §2] |
| PR-2 | Consumption comes only from a `vehicle_models` row, an alias or a category; no free-text consumption field exists; plausibility rules send a car to an admin review queue | [V, 11 §2.7] |
| PR-3 | Fuel price: fetched read-only from IPT at a low rate with attribution, cross-checked; hard checks reject; **every new value waits for an admin approval with a reason**; manual entries need a source URL; rows are append-only; a "freeze pricing" switch keeps the last approved value. *Amended Thu 24 Dec 2026 (B69), after the student's S0-139 of Fri 16 Oct 2026: a fetched value that passes the hard checks applies without an approval, audited as the system; one that fails keeps the last price and alerts the admins* | [V, 11 §1.6; PLAN D68; S0-139] |
| PR-4 | Electricity price: admin-set with a date and source; same approval and audit | APP-CONCEPT §2 |
| PR-5 | `pricing_settings` (driver weight 0.5, US$1.00 floor, rush-hour factor, per-km full-cost table for the legal ceiling) are versioned rows written by `admin_publish_pricing_settings` with a reason | [PLAN D75] |
| PR-6 | The legal ceiling (never more than the full cost of driving the trip) is a hard cap inside `seat_price` | APP-CONCEPT §2 (Law 243/2012) |
| PR-7 | The price is **locked at acceptance** (`fuel_price_id`, `pricing_settings` version and amount stored on the booking); a later price change never raises an accepted seat | [PLAN D76; 03 DL-7] |
| PR-8 | The fetcher is an Edge Function with an outbound allowlist (the IPT host only), a response-size cap, strict parsing, a timeout, and no HTML ever rendered | §15.5 |

Tests: T-PRC-01..06 (golden values to the cent, raised override refused, unapproved fuel row never used, legal cap hit, lock at acceptance, re-price only before acceptance); PT-PRICE-01 (send a `price` field to publish or accept → ignored or refused); PT-PRICE-02 (a vehicle with an out-of-dataset consumption cannot be created); PT-PRICE-03 (a non-admin cannot approve a fuel row).

### 11.1 Carpool, not taxi (Law 243/2012; campus update, Fri 2 Oct 2026, S0-33)
The map-first Home with its "Where to?" card (S0-31) **looks** like a taxi app; it must keep **working** as a carpool, because the cost-sharing framing under Law 243/2012 depends on it (research 07 §157). This is a legal note, not legal advice; USJ's legal service confirms it (as for the cost ceiling, 02 DQ-1). The rules that keep the framing, and where each is enforced:

| # | Rule | Enforced by |
|---|---|---|
| CF-1 | A passenger only joins a trip that a driver has already published (or accepts a driver's invite for that trip); "Where to?" lists drivers already making that trip | `search_trips`, `create_ride_request` (03) and the invite RPC take an existing published trip; no RPC creates a trip for someone else |
| CF-2 | A driver is never dispatched, sent or summoned to fetch anyone; the driver alone decides the route, the time and whom to accept | No "request a driver" or "nearest driver" flow exists; pins are matched to trips the driver already made |
| CF-3 | One end of every trip is a USJ campus; the other is the member's area (a pin); no campus ↔ campus trips, no free destinations | DL-18 (03) and the `campus_id` + `trip_direction` columns (02) |
| CF-4 | The passenger pays a server-computed **cost share**, never above the full cost of the trip; the driver can only lower it or make it free | PR-1, PR-6; paid trips per driver per day capped at 2 (§10.7) |
| CF-5 | Words: "cost share", never "fare" or "tariff"; never "book a driver" or "your driver is on the way" before the driver has accepted a request on their own trip | Copy review; 06 R-13 for the console; the charter (§20.8) |

Abuse case AC-29 (§4.2) tracks the residual risk.

---

## 12. Penalties, contests and evidence

### 12.1 Principles
1. **Money waits for the window.** Penalty money stays held until the contest window ends or a moderator decides [03 DL-5, DL-4].
2. **Marks are final only when the money is.** A `reliability_events` row is written only when the window passes or a dispute is decided.
3. **Evidence is built server-side** from timestamps the server received, not from device clocks [03 §1.5].
4. **Location is a hint, never proof.** Every location signal comes from the driver's phone [V, 12 §0 #1]; the passenger's reaction and a human decision are the safeguard.
5. **False claims cost something.** A claim rejected by a moderator is recorded in the claimant's dispute history, visible to moderators; repeated rejected claims lead to a warning, then a suspension. No new public count is added (APP-CONCEPT: counts are late cancellations, no-shows and late arrivals only).

### 12.2 Evidence sources
| Signal | Who controls it | Stored as | Strength |
|---|---|---|---|
| Request, acceptance, cancellation, edit transitions | Server | state rows with server times | Strong |
| Driver's « I'm here » tap or `at_pickup` quick reply | Driver | `arrival_events` (kind `driver_at_pickup`) or the message's quick-reply code and time | Medium |
| Passenger's `at_pickup` quick reply | Passenger | the message's code and time | Medium |
| « Absent » tap | Driver | `arrival_events` (kind `absent`), with the distance bucket to the pickup if live sharing is on | Medium |
| "Driver didn't come" report | Passenger | `disputes` / `arrival_events` (kind `driver_no_show_report`) | Claim |
| Live session start/stop | Driver | `live_sessions` | Medium |
| Geofence arrival, « Arrivé », « Bien arrivé(e) » | Driver / driver's phone / passenger | `arrival_events` with evidence buckets | Per 12 §1.1 tiers [V] |
| OSRM plausibility | Server | flags (`too_early`) | Sanity check only |

### 12.3 What an arrival event may carry
A DB `CHECK` on `arrival_events.evidence` accepts only these keys and value types, so a coordinate cannot be stored even by mistake [V, 12 §4.2–§4.3]:

| Key | Values |
|---|---|
| `dist_bucket` | `le150`, `le500`, `le2000`, `gt2000`, `unknown` |
| `acc_bucket` | `le20`, `le50`, `le100`, `gt100`, `unknown` |
| `dwell_s` | integer 0–600, a multiple of 10 |
| `mocked_seen`, `teleport_seen`, `live_share` | boolean |
| `app_version` | semver pattern |

All device events are POST bodies (never URLs), carry `client_event_id` for idempotent replay, and store `client_ts` and `received_at`; the effective time is `least(client_ts, received_at)` and windows start at `received_at` [03 §1.4–§1.5].

### 12.4 Rules per claim
| Claim | Available | Window | Money during the window | Evidence shown to the moderator |
|---|---|---|---|---|
| « Absent » (driver marks the passenger) | 5 min after the pickup time [APP-CONCEPT §2, 03 DL-1]; the passenger is notified at « I'm here » (offered first, not required) and at the mark | Passenger may contest 24 h | Held | Pickup time, "I'm here" time, both `at_pickup` codes, distance bucket at the tap, live session state, both members' dispute history |
| "Driver didn't come" (passenger) | From pickup + 15 min [03 §1.6] | Driver may contest 24 h | Held; refunded after the window if uncontested [03 DL-5] | Same timeline, from the other side |
| Late arrival (to a campus) | Computed from the trip's campus geofence event, else the driver's « Arrivé » tap, never the passenger's tap [03 DL-12] | Driver may contest 24 h (e.g. an accident) | The refund share held, once the wallet (X6) exists; the late mark itself is core since S0-58 (B38c) | Promised latest arrival, measured time and its source, flags (`too_early`, `far`, `mocked_seen`), live session |
| Late cancellation (either side) | Server time vs departure | Contest only for a system error | Per APP-CONCEPT | The cancellation's server time and reason |

### 12.5 Disputes
- `open_contest(booking_id, reason_code, note)` [03 §1.2] creates a `disputes` row; ≤ 5 per member per week (§14); note ≤ 500 characters, plain text.
- The console dispute view shows the timeline of §12.2, never a coordinate (none exists) and never chat content unless a party attached it through a report [V, 12 §2.4].
- Decisions: release, refund or split (≤ hold), with a mandatory reason; both parties are notified with the outcome; `audit_log` row; target 5 working days.
- Flags for moderators: contest rate per member, « Absent » marks per driver per month, repeated disputes between the same pair (two in 30 days) [V, 12 §2.7].

---

## 13. Moderation, admin controls and the audit log

### 13.1 Console security
- Own origin; React + Vite SPA with the headers and CSP of §16.3; SSO with PKCE; in-memory session; 15-minute idle logout and 8-hour absolute limit (06 §4.4); `private.assert_recent_sso('8 hours')` on every console RPC; step-up (10 min) for bans, roles, settings, prices and money.
- No service key in the browser; no SQL console; no bulk export in v1 (CSV is a later version, and it will prefix cells starting with `=`, `+`, `-`, `@` to stop formula injection, CWE-1236 [I]).
- **Staff confidentiality (added Wed 7 Oct 2026, ADD-SEC-DP):** before a moderator or admin role is granted (`admin_grant_role`, or `bootstrap-admin.sh` for the first admin, 06 §5.7, §9.6), the person has signed USJ's personal-data confidentiality commitment (University Council, 23 Feb 2022; research 01 R12). That USJ requires it of console staff is our reading [I], confirmed with STI at handover. The DG go-live checklist and AG 09 (b) record it (§20.14).
- Every read of sensitive data (report evidence, a member's private settings, a member's wallet history, the audit log) writes an `audit_log` row (ASVS 16.3.2 at L3 for sensitive reads) [I].

### 13.2 Reports and sanctions
- Categories: 02 §4's enum `report_category`: `harassment`, `inappropriate_message`, `unsafe_driving`, `asked_for_cash_or_fare`, `fake_identity`, `discrimination`, `spam`, `low_rating_followup`, `payment`, `charter`, `other` *(amended Tue 15 Dec 2026, B39 follow-ups, decided by Claude: this list used older names; 02 owns the enum, so the two now agree. `unwanted_contact_or_stalking` is `harassment`, `impersonation` is `fake_identity`, `payment_or_fraud` is `payment`. `appeal` is dropped: a sanctioned member appeals by writing to `support.contact_email` (06 OQ-C5), not through a report)*.
- Who may report *(Thu 17 Dec 2026, B39 follow-ups, the student's decision)*: an onboarded member who is active or suspended, never a banned member or one being deleted; a block never stops a report (see 03 §4.9). Accepted, bounded: like an active member, a suspended one can learn by filing that a past counterpart is banned or being deleted: the answer is `not_found`, raised before the rate limit and writing no report and no audit row, so it is unmetered, and it tells a suspended member no more than an active member already learns.
- Filing a report about a conversation or a message freezes into `reports.evidence` what the reporter shared (03 §3.17: without the yes, the reported message alone; amended Thu 24 Dec 2026, B40) with `legal_hold = true`; the reporter's identity is never shown to the reported member.
- Sanctions: warn → suspend 7 or 30 days → ban; always a human decision with a reason and an audit record (APP-CONCEPT §2); **a ban needs the admin role** [03 DL-10]; the subject is told the action, the reason and the end date, never the reporter. No sanction touches the subject's earned "Verified" mark (S0-38, 06 §9.3): it is a milestone kept for good, and while a suspension or a ban lasts the member is in no search and has no upcoming trip anyway (§6.7).
- Harassment reports can be read as data about penal offences (Law 205/2020; Law 81 Art. 97 licence regime) [V, 05 §4.1]: reports hold the minimum (category, short text, snapshot), keep a short retention (§20.7) and point serious cases to USJ's own procedure outside the app [U].

### 13.3 Ban registry
`private.banned_subjects.subject_hash = HMAC-SHA256(ban_hash_key, tid ‖ ':' ‖ oid)` (02 §6.1) is stored for an active ban; the key lives in Supabase Vault (`supabase_vault` ships with the image [V, 07 A.2 #5]); hook rule B8 refuses a new account with that hash; the hash is deleted when the ban is lifted. It survives account deletion only for the ban's duration (disclosed in the privacy notice). A suspension that outlasts the tenth day of an account deletion leaves the same keyed hash too, with an end date (`until`), until the suspension ends (B43, the student, 24 Dec 2026); the deletion job (every ten minutes) removes it, and the privacy notice says so. A report still open about the member on that day keeps the same code until the report is closed, or until the suspension it leads to ends; a ban it leads to keeps the code as any ban's (no end date is given to it).

### 13.4 `audit_log` specification
| Column | Type | Rule |
|---|---|---|
| `id` | `bigint generated always as identity` | — |
| `at` | `timestamptz not null default now()` | UTC (ASVS 16.2.2) |
| `actor_id` | `uuid null` | null for jobs |
| `actor_kind` | 02 enum `actor_kind`: `member`, `moderator`, `admin`, `system` (Edge Functions and jobs write `system`) | — |
| `action` | `text not null` | dotted code from the catalogue below (CHECK against the catalogue table) |
| `entity`, `entity_id` | `text`, `text` | table name and row id (02 §6.13.5) |
| `reason` | `text` ≤ 500 | **required** for every moderation, admin and money action |
| `diff` | `jsonb` | changed fields `{field: [before, after]}`, keys whitelisted per action; a CHECK refuses any key or value shaped like a coordinate, an e-mail, a phone number or a message body |
| `request_id` | `text` | correlates with the API log line |
| `prev_hash`, `row_hash` | `bytea` | hash chain, set by a `BEFORE INSERT` trigger |

- Append-only: `REVOKE UPDATE, DELETE, TRUNCATE` from everyone but the owner, and a trigger that raises; only the retention job deletes (after 12 months), and it writes a checkpoint hash before it does.
- **Catalogue (v1):** every console code of section 06 §17 (for example `role.grant`, `role.revoke`, `settings.update`, `moderation.warn` / `.suspend` / `.ban` / `.lift`, `report.view`, `report.dismiss`, `dispute.resolve`, `fuel_price.approve` / `.reject`, `electricity_price.set`, `vehicle_review.approve` / `.downgrade` / `.reject`, `wallet.kill_switch_on` / `_off`, `wallet.adjust`, `wallet.adjust_approve`, `ledger.view`), plus these security and member codes: `audit.view` (*B20, Wed 23 Dec 2026: {filter}*), `auth.signup_rejected`, `auth.reauth_forced`, `session.end_all`, `consent.grant`, `consent.withdraw`, `trip.publish` (*Amended Sat 28 Nov 2026 (B28 part 2a; decisions log): {campus_id, direction}, suggested, waits for the student, doc item 15*), `booking.create` (*Amended Tue 1 Dec 2026 (B33 part 2b; decisions log): {trip_id}, suggested, waits for the student, doc item 21 (i)*), `report.create` (*Amended Wed 16 Dec 2026 (B39 part 2; decisions log): {target_kind}, never the reporter's text or the target's id*), `export.requested`, `account.delete_requested`, `account.deleted`, `block.system_cancel` (*Amended Wed 16 Dec 2026 (B39 part 1; decisions log): {trip_id, booking_id}, one row per booking a block cancels, actor the blocker; no code for the block itself*), `live.session_start`, `live.session_stop`, `wallet.topup`, `wallet.hold`, `wallet.release`, `wallet.refund`, `wallet.withdrawal`, `wallet.event_rejected`, `wallet.ledger_checkpoint`, `security.rate_limit_flag`, `security.config_drift`. (The integration pass replaced this list's overlapping codes, such as `setting.update`, `moderation.unban`, `price.fuel_approved` and `wallet.kill_switch`, with 06's.)
- Tests T-AUD-01..03: update/delete refused for every role; chain verification detects an owner-level edit; every catalogue action is written by its RPC (one pgTAP assertion per RPC).

### 13.5 Ratings integrity (extra 4)
- Only the driver and a passenger of the same booking, after the arrival event, within 7 days, once per direction (unique constraint).
- Double-blind: a rating is revealed only when both sides have rated within the window; a one-sided rating stays hidden and counts in no average [PLAN D62]; the average appears after 3 revealed ratings.
- Stars and a fixed list of positive tags (Punctual, Safe driving, Friendly, Clean car); no public free text; a 1–2-star rating offers a private report instead.
- On account deletion the rater link is removed; aggregates stay.


---

## 14. Rate limiting and anti-automation

### 14.1 Mechanism
- **Database layer (every environment):** `private.rl_hit(p_action text, p_subject text, p_limit int, p_window interval)` keeps fixed-window counters in `rate_limit_counters(action, subject, window_start, hits)` with `insert … on conflict do update set hits = hits + 1 returning hits`; above the limit it raises `rate_limited` (HTTP 429, `detail = {limit, retry_after_s}`) [03 §1.3]. It runs inside the calling RPC's transaction, so a refused call changes nothing. The stored `action` is `<p_action>@<window seconds>`, so the two limits of one action in §14.2 (for example 60 per 10 min and 400 per day) keep separate counters even when their windows start at the same instant. Counters are purged 48 h after their window ends (amended Fri 13 Nov 2026, B11b cross-check; it was 48 h after `window_start`, which would reset a weekly limit; 02 §6.13.2).
- The subject is the member's id (a trip or series id for their edits, B47; a conversation and member id for chat); searches also count per trip for drivers. Values are `app_settings` rows (`limits.*`, `request.*`, `invite.*`, `pin.*`), editable by an admin with a reason.
- **Auth layer:** Supabase Auth's built-in per-IP limits (§5.3) [V].
- **Edge layer (self-hosted production):** per-IP limits at the reverse proxy for the REST, Auth, webhook and Realtime routes. Decided (amended Wed 7 Oct 2026, ADD-SEC-RECON; 01 §7.2 wins): Caddy with the `caddy-ratelimit` plugin (Apache-2.0), a custom build from the security step on (01 §3, §7.2; B100); 01 §7.2 owns the routes, the key and the values. Nginx `limit_req` is no longer an option. Staging is the same self-hosted stack (01 AR-1), so it uses the same edge limits.
- **Client IP (added Wed 7 Oct 2026, ADD-SEC):** every per-IP limit, at the edge and in Auth, counts the **full** client address from the client-IP chain of 01 §7.2 (Caddy trusts only `TRUSTED_PROXY_CIDRS`; GoTrue reads `Sb-Forwarded-For`, which only Caddy writes). The address is masked only when it is logged (§19.1). A client-supplied `X-Forwarded-For` or `Sb-Forwarded-For` never changes the count.

### 14.2 Limits (defaults)
| Action | Subject | Default | Setting key |
|---|---|---|---|
| `search_trips` | member | 60 per 10 min; 400 per day | `limits.search_per_10min`, `limits.search_per_day` (new) |
| Search monitoring flag | member | > 150 per day → console flag | `limits.search_flag_per_day` (new) |
| `search_passenger_requests` | driver | 30 per 10 min; 200 per day | `limits.pin_search_per_10min`, `limits.pin_search_per_day` (new) |
| Passenger pins | member | 5 open; 10 created per day | `pin.max_open_per_passenger` [03], `pin.max_created_per_day` (new) |
| Requests | passenger | 5 pending; 20 created per day | `request.*` [03] |
| Invites | driver | 8 pending per trip; 20 created per day | `invite.max_pending_per_trip` [03], `invite.max_created_per_day` (new) |
| Publish | driver | 10 publishes per Beirut day, a series counting once (*amended Thu 17 Dec 2026, B29; 03 §4.2 step 9*) | `limits.trips_per_day` [03] |
| Car saves (X1) | member | 20 adds or edits per Beirut day (*added Fri 25 Dec 2026, B57*) | `limits.vehicle_saves_per_day` [03] |
| Trip edits (each notifies passengers) | driver | 10 per trip per day | `limits.trip_edits_per_day` (new) |
| Messages | sender | 30 per minute [03]; 300 per day | `chat.max_per_minute` [03], `limits.messages_per_day` (new) |
| Reports | member | 10 per day | `limits.reports_per_day` [03] |
| Blocks | member | 50 per day | `limits.blocks_per_day` (new) |
| Contests | member | 5 per week | `limits.contests_per_week` (new) |
| Data export | member | 1 per 24 h | `limits.exports_per_day` [03] |
| Photo uploads (extra 1) | member | 10 per day | `limits.uploads_per_day` (new) |
| Top-up requests (extra 6) | member | 10 per day | `limits.topups_per_day` (new) |
| Withdrawal requests (extra 6) | member | 3 per day | `limits.withdrawals_per_day` (new) |
| Live session starts | driver | 5 per trip | `limits.live_starts_per_trip` (new) |
| Push token registrations | member | 10 per day (new or moved tokens; a refresh of the member's own token is not counted, B13a review round 1) | `limits.push_tokens_per_day` (new) |
| Consent grants (`record_consent`) | member | 20 grants per day (every grant call that passes the input checks, a no-op repeat included; a withdrawal is never limited, so withdrawing stays as easy as giving; added Sat 28 Nov 2026, B24 review rounds 1 and 2: the table it appends to and the audit log are append-only) | `limits.consents_per_day` (new) |
| Sign-in, sign-up, token | IP | Supabase defaults | Auth config |

*As built Wed 23 Dec 2026 (B47):* contests are counted in fixed 7-day Beirut windows; a live start past its limit
is `rate_limited` with `{limit, max}` and no `retry_after_s`; sessions ended by a roster change (L-6) or the kill switch do not count. The upload, top-up and withdrawal rows come
with X1 and X6.

**Shared addresses (added Wed 7 Oct 2026, ADD-SEC).** Campus Wi-Fi and mobile carriers put many members behind few addresses (NAT) [I]. The per-IP limits only stop floods; every business limit above is per member. Before go-live (B100) the edge values and Auth's per-IP values are checked against the k6 morning-peak profile and STI's answer on campus NAT (01 OQ-WAF-3), so a busy campus address is not refused at 08:00.

### 14.3 Tests
PT-RATE-01 (61 searches in 10 min → the 61st is 429 with `retry_after_s`), PT-RATE-02 (a scripted scan of pins over a grid stops at the caps and raises the monitoring flag), PT-RATE-03 (request and invite floods stop at the caps), PT-RATE-04 (Auth burst from one IP → 429), PT-RATE-05 (added Wed 7 Oct 2026, ADD-SEC: from an untrusted source, requests carrying a different spoofed `X-Forwarded-For` and `Sb-Forwarded-For` each time still share one bucket and stop at the cap, and Auth's audit row shows the real address; against Auth's limits from B16 and the edge limits from B100; the endpoint and a lowered test limit are chosen in S-EDGE-1 [I]) and PT-RATE-06 (added the same day: two clients behind a trusted source get separate buckets and their own audit addresses; in `compose-smoke` from B16, through the test WAF from B50a as PT-WAF-03). A load test with k6 runs **only against the self-hosted staging host**, never against third-party hosts or public map servers (§25.2).

---

## 15. Input validation, output encoding and injection

### 15.1 Layers
1. **zod** schemas in `packages/schemas`, shared by the app, the console and the Edge Functions; the app validates for UX.
2. **The RPC re-validates everything** (ASVS 2.2.2); a client check is never trusted.
3. **DB constraints** are the last line: `CHECK`s, enums, `NOT NULL`, lengths, foreign keys, the unique indexes that encode business rules.

### 15.2 Field rules
| Field | Rule |
|---|---|
| Coordinates (pins, stops) | `latitude` 33.0–34.8, `longitude` 35.0–36.7 (Lebanon bounding box) and within `trip.pin_distance_km` of the trip's (or the search's) campus; stored as `geography(Point, 4326)`; the server rounds to 6 decimals *(Amended Sat 28 Nov 2026 (B28 part 2a, review round 2; decisions log): 5 decimals, about 1 m, as 02 §1.2 and 04 §1.1 have it, the coarser value; `publish_trip` rounds so)* |
| Times | ISO 8601 with offset; a published departure within `[now + trip.publish_min_lead (30 min), now + trip.publish_horizon]`, an edited one ≥ `now + trip.min_lead` (15 min) (03 DL-16); local time within 05:00–22:59 Asia/Beirut [03 DL-6]; latest arrival after departure and within `trip.max_promise_span` |
| Seats | integer 1–4 |
| Free text | request/invite note ≤ 200; message ≤ 1,000; report ≤ 1,000; contest note ≤ 500; driver cancel reason ≤ 140 [03 §1.6] |
| Text normalisation (all free text and IdP names) | Unicode NFC; remove C0/C1 control characters (keep line breaks in messages); **remove bidirectional override and isolate characters** (U+202A–U+202E, U+2066–U+2069) so a name or note cannot display reversed or spoofed text [I]; trim; at most 3 consecutive line breaks |
| Names | from the IdP only, ≤ 100 characters after normalisation |
| Enums | direction, kinds, reason codes, quick-reply codes, report categories: closed lists |
| Money | `bigint` minor units; within the product and legal limits |
| Ids | UUID v4 format for every object id, `client_request_id` and `client_event_id` |
| `app_version` | semver |

### 15.3 Injection
- PostgREST parameterises its queries; RPCs use static SQL. If dynamic SQL is ever unavoidable, only `format('%I', …)` / `%L` with an allowlisted identifier (ASVS V1).
- supabase-js filter strings (`.or()`, `.filter()`) are never built from user input; searches go through RPCs with typed arguments.
- Semgrep custom rules: `sql-execute-concat` (an `EXECUTE` with `||` or an unformatted `format`), `postgrest-filter-interp` (a template literal inside `.or(`/`.filter(`), `no-dangerously-set-inner-html`, `no-webview`, `expo-public-secret` (`EXPO_PUBLIC_*SECRET|KEY|TOKEN` other than the publishable key), `authz-no-email-metadata` (SQL policies mentioning `email`, `user_metadata`, `raw_user_meta_data`), `no-console-log-location` (logging an object with `lat`/`lng`/`coords`). Each rule ships with a failing fixture that proves it fires [PLAN W6.5].
- Injection is also tested dynamically: ZAP API scan on staging, and SQL-metacharacter and filter-syntax probes in every search and text parameter during the self-pentest (PT-INJ-01..04). The organiser's research area is SQL-injection detection [V, 07 B.1 #12], so the dossier shows these results explicitly.

### 15.4 Output encoding and XSS
- The app renders user text only with React Native `<Text>` (no HTML); no WebView renders user content.
- The console uses React escaping only: no `dangerouslySetInnerHTML`, no Markdown or HTML rendering of user text; strict CSP (§16.3).
- Links in chat and notes are plain text; opening needs a confirmation showing the full host; only `https:` URLs open; `javascript:`, `data:`, `intent:` and custom schemes are never opened.
- Every server response the app or console parses goes through zod (API10).

### 15.5 Outbound calls and SSRF
- No Edge Function ever fetches a URL supplied by a user.
- `packages/net/safeFetch(url)`: HTTPS only; host ∈ the allowlist for that function (`osrm` internal host, the traffic-API host, the IPT host, the Expo Push host, the MockWallet host); redirects not followed (ASVS 15.3.2); 5 s timeout; response size cap; JSON (or the expected content type) only.
- The check `edge-fetch-safe` fails on a raw `fetch` in `supabase/functions/`. *As built Thu 24 Dec 2026:* it is not a Semgrep rule but `tools/ci/edge-fetch.ts`, which reads the syntax tree and runs with the unit tests, since patterns missed ways of writing the name. It reads the functions and the packages the deploy stages beside them (`push`, `net`, `i18n`). A finding is any use of `fetch` as a value, and any use of `globalThis`, `self` or `window` other than naming one of its other members (so no local is called `fetch`, `self` or `window`). Test files are not read. Left out: `_shared/project-fetch.ts` (the project's own API client), `safe-fetch.ts`, and `packages/push/src/expo.ts`, which keeps its own `fetch` until it moves to `safeFetch` (B15's note of 9 Dec). Not seen: `node:http` and other modules that reach the network, `new Function`, `WebSocket`, `EventSource`, `Deno.connect`.

### 15.6 Errors
- Clients receive the stable error codes of `03-domain-logic.md` §1.3 plus a `request_id`; never a stack trace, SQL text or internal identifier (ASVS 16.5.1).
- Edge Functions have a catch-all that returns `{"code": "internal_error", "request_id": …}` and reports the detail to GlitchTip with scrubbing.
  - *As built Thu 24 Dec 2026 (B50, part 1; decisions log):* GlitchTip is not used (no error-tracking server, B17), so the detail is not reported anywhere and only the id is logged. `supabase/functions/_shared/request-id.ts` wraps each of the eight Edge Functions: the id is the `x-request-id` the request came with when that is a UUID (the proxy's once it sets one; a caller can send one too, and nothing is decided on it), else a new one; every answer carries it in the `x-request-id` header; an error answer with a JSON object body also gets `request_id` in the body (the function's own keys stay, and a `request_id` it sent is replaced); a fault nothing caught is answered `{"code": "PT500", "message": "internal", "request_id": …}` (`message` is the code the clients read; `internal` is not in their catalogue, so they show the generic sentence), and one log line per failed answer holds `fn`, `request_id` and `status`, never the fault's text. PostgREST's and Auth's answers carry no id yet: the proxy has to give one (a Caddy and host change, later), and the app and console still show a reference they make themselves (a later part).
- Everything fails closed (ASVS 16.5.3): a hook error denies the token, an RPC error rolls back, a webhook with any doubt is not applied.

### 15.7 Deep links
- Scheme per environment (`cousj`, `cousj-staging`, `cousj-dev`); routes `auth/callback`, `trip/<uuid>`, `chat/<uuid>`, `requests?box=to_answer|sent|history`, `wallet`, and the other paths of 05 §12.1 that 05 §3.2 keeps. *Amended Tue 1 Dec 2026 (B25): it said `requests/<uuid>`, which is no route: the Requests tab takes only `box`, and one request opens at `request/<uuid>`; `parseLink` (`apps/mobile/src/lib/links.ts`) is the grammar as built.*
- The router validates every parameter with zod; an invalid, unknown or foreign link opens M68 "Not found / unavailable" (with a Home button), never another member's object (05 §12, B25 `link-01`).
- A deep link never performs a state change by itself; the target screen fetches under RLS and any action needs a tap.
- Push notification `data` holds `{type, id, url?}` only: `type` the notification's type, `id` the notification's id, `url` the row's `deep_link` when it has one, in the grammar above (at most 500 characters), whose path can name the target's id. It never holds a name, place, amount, coordinate, e-mail, message body or token. Who keeps that true: every function that writes a notification builds `deep_link` only from a path of the grammar and UUID ids, never from member text (its own pgTAP case, with the step that adds the writer; none writes one yet); the column's CHECK limits it to 500 characters and one of the three build schemes (`notifications_deep_link_chk`; the app accepts only its own); the app's `parseLink` refuses a `url` that carries a token or falls outside the grammar. *Amended Tue 1 Dec 2026 (B25): it said `{type, id}` only; `notify-dispatch` also sends `url` (03 §3.20's note of Sat 28 Nov 2026).*

---

## 16. Transport, platform and device hardening

### 16.1 Transport
- Public hosts (API with Auth, REST, Realtime, Storage and Functions; console; tiles; errors; www; MockWallet and Keycloak in staging only; amended Wed 7 Oct 2026, ADD-SEC-RECON: OSRM is not a public host, 01 AR-6 and §4 row 17) are served by the reverse proxy with TLS 1.2/1.3 (Mozilla "intermediate"), automatic ACME certificates or STI-provided certificates (USJ's DNS carries a HARICA verification record [V, 03 §5.6]); target grade A on testssl.sh.
- HSTS `max-age=31536000; includeSubDomains` on the console and API hosts.
- Realtime only over WSS (ASVS 4.4.1).
- Internal traffic (PostgREST, Auth, Realtime, Postgres, OSRM) stays on the private Docker network; Postgres is never published on a public port; a remote database connection would use `sslmode=verify-full`.

### 16.2 Mobile app
| Area | Rule |
|---|---|
| Network | Android cleartext off (`usesCleartextTraffic=false`), no user-installed CAs trusted (the default for API 24+ [I]); iOS ATS with no exceptions |
| Permissions | `INTERNET`; foreground location (fine and coarse) requested just in time; `POST_NOTIFICATIONS` asked in context (after the first request or publish) [V, 04 §6.2]; from the core live-location step (B38a; S0-58), `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_LOCATION`; photos (extra 1) through the system photo picker, so no camera or photo-library permission [I]. Nothing else; CI compares the merged manifest and Info.plist with this list (*amended Sun 18 Oct 2026, S0-157, B04b: `cleartext-guard` compares the manifest as the config plugins leave it, for staging and production; `app.config.ts` blocks the permissions Expo's template adds (SYSTEM_ALERT_WINDOW, VIBRATE, storage); the Gradle-merged manifest is compared from B04c, which builds it*; *amended Wed 21 Oct 2026, S0-159, B04c: `native-guard` compares what `expo prebuild` writes for staging and production (the main and release source sets, `res/xml`, `Info.plist`, `PrivacyInfo.xcprivacy`); the Gradle-merged release manifest, which adds every library's own manifest, is compared from B04d, which installs the Android toolchain and runs `processReleaseMainManifest` in native-guard's copy*; *amended Thu 5 Nov 2026, B04d review round 2: the merged release manifest may also name the app's own permissions that it declares there itself with `protectionLevel="signature"` under the app's package (AndroidX's `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`), which no other app can hold*; *amended Wed 9 Dec 2026, B14b (Q8b, the student's yes of Wed 9 Dec 2026, given in the Orchestrator chat and relayed to this lane; ADR 0015): MapLibre React Native's own manifest brings foreground location, fine and coarse, which `native-guard` and `cleartext-guard` now allow, and nothing more; only a map that needs the position (the pin picker, M17) asks, once, the first time it opens, after the in-app explainer and a tap on Continue (BR-07.1); Home, the trip day and app start never ask (05 §10.1), and later opens only read the answer; a refusal leaves the map working, the pin placed by hand; `native-guard` also refuses an iOS "always" location key and a `location` background mode (L-2)*; *amended Tue 15 Dec 2026, B14b (the student's answer, option A): `ACCESS_NETWORK_STATE` joins the list, since MapLibre's own manifest also asks for it and its connectivity check reads it (a normal permission: no prompt, no personal data); MapLibre's `ACCESS_WIFI_STATE` does not join, and `app.config.ts` removes it; the next phone session checks that the map still loads and handles going offline*; *amended Wed 9 Dec 2026, B25, the student's yes, 9 Dec 2026, via the Orchestrator chat: push through expo-notifications also needs `POST_NOTIFICATIONS` (the prompt), `WAKE_LOCK`, `ACCESS_NETWORK_STATE` and `com.google.android.c2dm.permission.RECEIVE`, the three that Firebase Cloud Messaging's library declares to receive a push; they join the list (the network state is also MapLibre's, above). `RECEIVE_BOOT_COMPLETED` (expo-notifications restores scheduled local notifications after a reboot; CoUSJ schedules none) and ShortcutBadger's twenty launcher badge permissions stay off the list, removed by `app.config.ts`; ADR 0014*); *amended Thu 24 Dec 2026, B38a (Android run 51509266795; the student's decision of that day): `RECEIVE_BOOT_COMPLETED` stays off, and expo-task-manager 57.0.24 is patched so the job that carries the live location's fixes is not persisted (a persisted job crashed the app after Start trip), and built from source with `unimodules-app-loader` (`expo.autolinking.android.buildFromSource`), since its prebuilt binary would ignore the patch; ADR 0030, and `tools/checks/task-manager-patch.test.ts` fails if the patch is lost or the version moves* |
| Exported components | Only the launcher activity and the deep-link intent filters |
| Backup | Android backup rules exclude SecureStore and the app's caches |
| Logging | Release builds strip `console.*` except error codes; no token, id pair or coordinate is ever logged |
| Updates | **OTA updates disabled in production builds** (EAS Update code signing is a paid plan) [V, 05 V.1 #41]; server-side minimum version check (MASVS-CODE-2) |
| Screenshots | Not blocked (accessibility and our own recordings) [V, 09 §3.7 T5] |
| Bundle ids | Development and staging use their own ids; the production id is reserved for USJ's store accounts [V, 07 A.2 #9] |

### 16.3 Console response headers
```
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'nonce-<per-request uuid>'; img-src 'self' data: https://<api-host> https://<tiles-host>;
  connect-src https://<api-host> https://<tiles-host> https://<errors-host>; font-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none';
  frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: geolocation=(), camera=(), microphone=(), payment=(), usb=()
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-origin
X-Robots-Tag: noindex, nofollow
Cache-Control: no-store            (index.html and every authenticated response)
```
A Vite build has no inline scripts, so `script-src 'self'` needs no nonce; if a UI library injects inline styles, add their hashes rather than `'unsafe-inline'`, and record any exception in an ADR [V/I, 05 §7.4.4]. The same headers apply to the account-deletion web page (§21). ASVS 3.4.1–3.4.6.
**Owner (amended Wed 7 Oct 2026, ADD-SEC-RECON):** 06 §6.2 owns the console's headers; the block above now copies it (the other headers too: `usb=()`, `Cross-Origin-Resource-Policy` and `X-Robots-Tag` added Wed 7 Oct 2026). In its CSP: no `wss://` (the console uses no Realtime, 06 AC-4), our own tiles host for the campus map preview (amended Wed 23 Dec 2026, S0-138; before it, no tiles host), the per-request style nonce, and the GlitchTip ingest origin. If this block and 06 §6.2 ever differ, 06 §6.2 wins.

### 16.4 Deliberately excluded (with reasons, dossier §7)
- **Certificate pinning (MASVS-NETWORK-2, an L2 control):** with a hosted backend the certificates rotate outside our control, and a wrong pin locks every user out until a store update; Android already ignores user CAs. Roadmap: once USJ self-hosts, pin the intermediate CA's SPKI with a backup pin and a remote switch [V/I, 05 §7.4.1]. Behind USJ's WAF (01 §7.4) the app sees the WAF's certificate chain (HARICA), not Caddy's, so pinning stays excluded unless STI commits in writing to that CA and to announcing changes (amended Wed 7 Oct 2026, ADD-SEC).
- **Root/jailbreak detection and anti-tamper (MAS-R):** every rule is server-enforced, so a rooted phone gains nothing a raw HTTP client could not do; detection can be bypassed and produces false positives [V/I, 05 §7.4.2].

### 16.5 Builds and releases
- Release builds are produced by CI from a tag, in a GitHub Environment that needs manual approval and holds the build credentials; signing keys never enter the repo.
- Each release attaches its SBOM and the security report pack (§18).

### 16.6 WAF compatibility (added Wed 7 Oct 2026, ADD-SEC)
The 7 Oct instruction asks the selected solution to show compatibility with USJ's security mechanisms, « notamment le WAF ». 01 §7.4 owns the edge design and the STI integration sheet; this part owns the security rules and the evidence. Until e-mail 2, question 2, is answered (index OQ-EB-44), its default applies: compatibility shown with an open-source WAF (the OWASP CRS) in front of our test environment, plus the integration sheet, a security test plan (Annex J) and a pentest report. USJ's WAF being F5 is inferred, not confirmed.
- **Defence in depth, not a dependency.** Every control of §5–§15 holds with the WAF bypassed. PT-WAF-01 proves both halves: attack payloads are blocked at the test WAF, and the same payloads sent to the normal hostnames are still refused by the application.
- **No bot defence on API hosts.** No JavaScript challenge, CAPTCHA, client-side integrity check or JavaScript DoS mitigation on `api.*`, `tiles.*` or `errors.*`, and nothing injected into the console's pages. Rate limits stay ours (§14).
- **Exclusions are narrow and recorded.** Each names host, path, argument and CRS rule ID, with its reason and the test that needs it (`infra/waf/cousj-exclusions.conf`); no rule is disabled globally, and no exclusion is added to pass a test without understanding the match. CRS 931130 on the console's `redirect_to` is expected in production too (01 §7.4).
- **Honest claim.** The dossier says "passes the OWASP CRS 4.25 LTS at paranoia level *n* with *N* documented exclusions" and lists them; compatibility with USJ's own WAF is claimed only after STI has tested it. coraza-caddy does not inspect WebSocket frames, so frame limits are covered by the measured sizes in the sheet, not by the lane.
- **Separate hostnames.** The test WAF fronts only the `waf-*` names; the demo, ZAP and the pentest's raw-HTTP cases use the normal names (§25.2), so they test the application, and a false positive cannot break a live demo.
- **Test WAF logs.** Relevant transactions only, as JSON, with audit parts that exclude request headers and bodies (`AFHZ`: no `Authorization`, `apikey`, cookie or body is written) [I, Coraza's support checked in B50a]. Rule messages can quote the matched value, so the log stays on the staging host (fictitious data only), is kept 14 days (§19.1's WAF row) and is included in PT-LOG-01's grep (§19.2). *As built Wed 23 Dec 2026 (B50a, ADR 0026):* no matched value is kept: each entry is rewritten to its ID, time, method, path shape, blocked flag, rule IDs and known argument names (no status, no client address). The entries have their own pipe, and a line that is not a whole one is counted, never copied. USJ's WAF log is a personal-data sink: the integration sheet asks STI to mask tokens, codes, coordinates and free text, to log no WebSocket frames, to keep it 30 days or less and to limit it to STI security.
- **Clients survive a block.** A response that is not JSON, or is `text/html`, becomes the client error `edge_blocked` in the app (05 §4.4) and the console (06 §8.2): a message with the support ID, no crash, and an error event without the body.
- **Tests:** PT-WAF-01..06 (§25.4), in the WAF lane (B50a in detection mode; blocking mode at the start of B99); evidence in `evidence/waf/<date>/`. PT-EDGE-01 (slow requests) and PT-WS-01 (an oversized frame, a foreign `Origin`) cover what the lane cannot show; they run with the self-pentest on the normal hostnames (§25.2; added Wed 7 Oct 2026, ADD-SEC).

**USJ's security mechanisms → compatibility evidence** (the addendum says « mécanismes », plural; SD chapter 7):
| USJ mechanism | How CoUSJ fits | Evidence |
|---|---|---|
| The WAF (product unknown; F5 inferred) | This section; 01 §7.4 and the STI integration sheet | the WAF lane (PT-WAF-01..06), `evidence/waf/<date>/` |
| STI's reverse proxy or ADC and HARICA certificates | TLS at the WAF with the full chain; Caddy on STI's certificates; the client-IP chain (01 §7.2, §7.4) | PT-RATE-05/06, PT-WAF-03; testssl on STI's endpoint at go-live [U] |
| Entra ID policies (Conditional Access, MFA) | Sign-in only through USJ's tenant; MFA strength is USJ's policy (§5.9) | the go-live acceptance run (01 §8.4.1 item 14: an account with MFA signs in) |
| The egress firewall | The allowlist of hosts CoUSJ calls (01 §5.5; every host in 01 §3.1) | the DG go-live checklist |
| A SIEM (OQ-EB-30, OQ-S8) | Structured JSON logs without personal data (§19), ready to forward | §19.1's inventory; PT-LOG-01 |
| USJ's backups and data-protection policies (2022, 2023) | §20.14 (DPO approvals, retention row, backup tapes) | SD chapter 6 |

---

## 17. Secrets

### 17.1 Inventory
| Secret | Used by | Stored in | Rotation | Owner at handover |
|---|---|---|---|---|
| Supabase `sb_secret_…` key | Edge Functions, seed (local), CI integration tests (local stack only) | Edge Function secrets; self-host `.env` on the server (root-only, mode 600); never on a laptop for staging | on suspicion; at handover | STI |
| JWT signing keys (self-host) | Auth, PostgREST, Realtime | server `.env` / key files | at handover and yearly [I] | STI |
| Postgres role passwords (self-host) | services | server `.env` | at handover | STI |
| Entra client secret (production) | Auth (Azure provider) | Auth configuration only | lifetime 6–12 months (Microsoft caps at 24 and recommends < 12) [V, 07 A.2 #4] | STI (they create it) |
| Entra client secret (our test directory) | staging Auth | staging Auth configuration | 6 months | student |
| Keycloak admin password and client secret | Keycloak, staging Auth | staging host `.env`; Auth configuration | at each rebuild | student |
| `ban_hash_key` | hook B8, moderation | Supabase Vault | on suspicion (re-hash active bans; a ban whose account is deleted cannot be re-hashed and is lost, §5.5) | STI |
| MockWallet webhook HMAC secret(s) | `wallet-webhook`, the mock | Edge Function secrets; mock server `.env` | on suspicion; two may be active during rotation | student → STI |
| Traffic-API key | the traffic adapter Edge Function | Edge Function secrets; key restricted to that API [I] | yearly | student → USJ |
| Expo push access token ("enhanced push security") [V, 04 §6.1] | `notify-dispatch` | Edge Function secrets | yearly | USJ |
| FCM service account key / APNs key (only if branch A) | Expo push credentials | EAS credentials store | per platform guidance | USJ |
| EAS / Codemagic tokens | CI release and iOS-simulator jobs | GitHub Environment secrets | on suspicion | student → USJ |
| Backup encryption key | backup job | server secret file + offline copy | at handover | STI |
| Staging host SSH keys | operator | operator's machine, passphrase-protected | at handover | STI |
| DuckDNS token (the free staging hostname, 01 §7.1; student answer 28 Sep 2026) | `scripts/dns-update.sh` | host `.env` + password manager; never logged (the update call carries it) | on suspicion, and after the competition | student |

### 17.2 Rules
- No secret in the repo, in fixtures, in screenshots or in prompts; `.env.example` lists names only; gitleaks runs pre-commit, in CI and over the full history.
- No secret in any `EXPO_PUBLIC_*` variable: those are inlined in plain text in the app [V, 05 §7.2]. The app holds only the publishable key and public URLs.
- Claude never writes `.env` files or secret values (the student's global rule); it writes `.env.example` and the configuration table in the DG.
- Every project account (GitHub, Supabase, Expo, Codemagic, Oracle Cloud, the first staging host since the hosting order of 28 Sep 2026, the Entra test directory, Keycloak admin) uses the student's USJ address with a personal recovery e-mail and 2FA, and is listed in the accounts inventory for handover (APP-CONCEPT §2). Two exceptions, also listed there (verifier fix, 28 Sep 2026): Azure for Students uses the **personal Microsoft account** of 01 §8.3 (so the test directory is not inside USJ's tenant), verified as a student through the USJ address; DuckDNS and Tailscale (if used) have no password of their own and are signed in through the project GitHub account (01 §5.4.1). *(Corrected Wed 23 Dec 2026, from the decisions log's AT-1 row of 17 Dec, which replaces the Azure part of this bullet: the Azure for Students subscription is in USJ's tenant. It holds backup storage only, which the student sets up and holds the keys to in the Azure portal. Nothing is ever created in USJ's directory: no user, app registration, service principal or other Entra object. Claude never signs in there. The test directory above is not made.)*
- Rotation runbook `RB-03`: for each secret, where to create the new value, where to put it, how to verify, how to revoke the old one; rotate **everything at once** on any suspicion of CI compromise (non-atomic rotation let the attacker keep access in the 2026 Trivy incident [V, 05 §7.3]).

---

## 18. Supply chain and the CI security pipeline

### 18.1 Tools ($0)
| Purpose | Tool | Licence / cost | Where | Gate |
|---|---|---|---|---|
| SAST | Semgrep CE with `p/typescript`, `p/react`, `p/secrets`, `p/owasp-top-ten` + the custom rules of §15.3 | engine LGPL-2.1; Semgrep-maintained rules are for internal use, so they are not bundled into the handed-over code [V, 05 V.1 #28] | pre-commit + CI | block on High or any custom-rule hit |
| Secrets and PII | gitleaks CLI (the binary, not the Action, which needs a licence key for organisation repos) + custom rules (§22.3) | MIT; $0 [V, 05 V.1 #30] | pre-commit + CI + full history | block on any finding |
| SCA | osv-scanner v2 (`osv-scanner scan source -r .`) [V] + `pnpm audit --audit-level=high` | Apache-2.0 | CI + weekly | block on High/Critical with a fix available, unless an accepted exception exists (§18.4). *Amended Sun 18 Oct 2026 (B02b): osv-scanner reads `pnpm-lock.yaml` (`--lockfile`), the app's lockfile only, and blocks every known vulnerability for now, stricter than this row; the first accepted exception brings the ignore entry. Amended Thu 24 Dec 2026: it also reads `tools/ci/eas-cli/package-lock.json`, whose one exception sits in the `osv-scanner.toml` beside it (ADR 0029)* |
| Dependency updates | Dependabot for npm and Actions, with a cooldown (3-day default for version updates; security updates not delayed) [V, 05 V.1 #15]. *Amended Sat 17 Oct 2026 (B02b): 7 days by default and 30 for majors, as 09 §4.14 says, since pnpm's `minimumReleaseAge` refuses anything younger than 7 days; Docker joins with the first Dockerfile or compose file*. *Amended Tue 10 Nov 2026 (S0-163): routine version updates open no pull request (`open-pull-requests-limit: 0` on every ecosystem in `.github/dependabot.yml`). They are taken in one grouped dependency pass per milestone, before each gate (G-F, G-C, G-Q, each G-X, G-FREEZE), in its own PR, with the 7-day release-age rule; `images.lock` and the action SHA pins are updated by hand in that pass. Security updates still open their PRs, without delay, and follow the step rules (S0-150); in practice they exist for the npm lockfiles only, since GitHub raises none for a container image and none for an Action pinned by SHA. The monthly advisory review (ADR 0005) stays, with one line added: it also checks the container images of `infra/compose/images.lock` and the pinned Actions for security releases, and takes one that is a security fix at once, in a `deps/…` PR. So the "PRs" of the last column are now the npm security updates' PRs, the grouped pass's PR and those `deps/…` PRs* | $0 | weekly | PRs |
| Install hygiene | pnpm (section 09 §2.3, integration pass): `pnpm-lock.yaml` committed; `pnpm install --frozen-lockfile`; `minimumReleaseAge` 7 days; dependency build scripts blocked unless allow-listed (`strictDepBuilds`/`allowBuilds`) [V, 09 §11]; (the npm equivalents `npm ci` and `min-release-age=7` [V, 05 V.1 #16] apply only if the repo ever moves to npm); `ignore-scripts` evaluated in the P1 CI step and enabled where the build tolerates it (allowlist in an ADR) [I] | $0 | dev + CI | policy |
| Workflow lint | zizmor (static analysis for GitHub Actions) [V, MIT] | $0 | CI | block on High |
| Database lints | Splinter (Supabase advisors SQL) against the local stack [V] | Apache-2.0 [I] | CI | 0 ERROR; WARN allowlisted with reasons |
| RLS and RPC tests | pgTAP via `supabase test db` + basejump helpers [V] | $0 | CI | block on any failure |
| Containers and config (self-host) | Trivy image and config scan, **pinned to a full commit SHA of `trivy-action` ≥ v0.35.0** (earlier tags were force-pushed to malicious commits in March 2026, CVE-2026-33634; safe: trivy ≤ 0.69.3, trivy-action 0.35.0, setup-trivy 0.2.6) [V, GHSA-69fq-xp46-6x23] | Apache-2.0 | CI (when the compose changes) + nightly | block on Critical with a fix. *As built Sun 27 Dec 2026 (B100, ADR 0034): the trivy binary 0.77.0, pinned by SHA-256 (no Action), released after the fixed versions of the March 2026 compromise; images only, run by hand* |
| DAST | ZAP baseline (console) + ZAP API scan (staging PostgREST OpenAPI, fetched with the secret key inside CI only) | Apache-2.0 | weekly from B50 (09 §5.4 `zap`; *as built Wed 23 Dec 2026: the API scan runs on a local stack in CI, only the console baseline and testssl on staging*) and before every gate and release tag (amended Wed 7 Oct 2026, ADD-SEC-RECON: was "nightly"; weekly is what the CI design and its minute budget run) | block the release on High |
| Mobile static analysis | MobSF in Docker on the release-candidate APK; the iOS simulator build if MobSF accepts it [U] (a device IPA needs an Apple account) [V, 05 V.1 #27] | GPL-3.0 (tool only, not shipped) | per release candidate | no unexplained High |
| TLS | testssl.sh | GPL-2.0 (tool only) | per staging deploy | grade A |
| SBOM | CycloneDX (~~`@cyclonedx/cyclonedx-npm`~~ *amended Sat 17 Oct 2026, B02b: `pnpm sbom`, built into pnpm; cyclonedx-npm does not support pnpm; ADR 0004*) | Apache-2.0 | release | artifact |
| Licences | a licence report (npm packages and container images, 09 §9.3) checked against the allow-list of 09 A3 (amended Wed 7 Oct 2026, ADD-TECH; this said "no GPL/AGPL code in the mobile bundle"): OSI-approved licences plus ODbL-1.0, CC-BY-4.0, CC0-1.0 and OFL-1.1; no copyleft in the app or console bundles; anything else only through `security/licence-exceptions.yaml` (first entry `@sentry/cli`, FSL-1.1-MIT, build-time only) | $0 | CI | block on a licence outside the allow-list with no exception |
| Repo posture | OpenSSF Scorecard [I] | Apache-2.0 | weekly | advisory |
| Load | k6, against the self-hosted staging host only | AGPL-3.0 (tool only) | before the load-test deliverable | evidence |
| WAF compatibility (added Wed 7 Oct 2026, ADD-SEC) | OWASP Coraza (`coraza-caddy`) + OWASP CRS 4.25 LTS on the `waf-*` staging hostnames (01 §7.4) | Apache-2.0; $0 | weekly `waf-lane` from B50a | detection mode: every would-block event fixed or excluded with a reason; blocking mode from B99: green, else the release is blocked |

CodeQL is **not** used: its licence forbids CI use on a private, non-open-source repository [V, 05 V.1 #7]; the repo stays private until the results (APP-CONCEPT §2).

### 18.2 GitHub Actions hardening
- Every `uses:` pinned to a 40-character commit SHA (a comment keeps the version); Dependabot updates the pins. **Amended Tue 10 Nov 2026 (S0-163):** the pins are updated by hand in the grouped dependency pass of each milestone (§18.1), since routine version updates open no pull request. Dependabot raises no alert, and so opens no security update, for an Action pinned by SHA: GitHub's alerts cover semantic-version references only [V, docs.github.com, About Dependabot alerts]. Between two passes, the monthly advisory review checks the pinned Actions for security releases (§18.1). zizmor's `known-vulnerable-actions` audit also runs in `static` and in the nightly on `main`; it is online and needs the step's `GH_TOKEN` [I: read from zizmor's source, not run here against a vulnerable SHA pin].
- `permissions: { contents: read }` at the top of every workflow; write permissions per job only.
- `actions/checkout` with `persist-credentials: false`.
- No `pull_request_target`; no workflow runs untrusted code with secrets.
- The release workflow runs in a protected Environment with manual approval; it is the only place that holds build tokens.
- Branch protection on `main`: PR required, required checks (§18.3), no force-push, no deletion; Claude never pushes to `main`; it merges PRs only per `CLAUDE.md` step 10.
- Docker images in the compose pinned by digest.

### 18.3 Gates
| Blocking on every PR | Nightly / per release (blocks the release, not the PR) |
|---|---|
| lint + types + unit; `db` job (pgTAP matrix 100 %, hooks, RPCs, retention, wallet invariants once extra 6 exists); Splinter 0 ERROR; coverage checks; gitleaks 0; Semgrep 0 High and 0 custom-rule hits; osv / pnpm audit; zizmor; config check; location code-path guard (from B38a); inventory check; licence check | ZAP baseline + API scan; Trivy; MobSF (release candidates); testssl; Android E2E against staging; the log-grep test (PT-LOG-01) |

### 18.4 Remediation timeframes (ASVS 15.1.1 / 15.2.1)
| Severity | Fix within | Otherwise |
|---|---|---|
| Critical | before the next merge if a fix exists; else 7 days with a mitigation | stop feature work |
| High | 30 days | accepted exception in `security/exceptions.yaml` with a reason, an owner and an expiry date (*amended Sun 18 Oct 2026, S0-157: the record is `osv-scanner.toml`, whose `ignoreUntil` makes the scan block again on the expiry date, mirrored by `audit.ignore` in `pnpm-workspace.yaml`; every entry expires within 30 days, Medium ones too, so none waits for the end; the owner is the student; a fix that exists is applied instead, by a pnpm override and, if needed, a small patch*) |
| Medium | 90 days | same |
| Low | next dependency cycle | — |

---

## 19. Logging and monitoring without personal data

### 19.1 Log inventory (ASVS 16.1.1)
| Source | Content | Personal-data rule | Retention | Access |
|---|---|---|---|---|
| `audit_log` | §13.4 | member ids only; `meta` whitelisted | 12 months (money actions with the ledger) | admins (reads audited); *as built Mon 21 Dec 2026 (contest and member since Wed 23 Dec 2026), B20:* a moderator reads the 20 newest rows of one report, contest or member they may open through `admin_entity_audit` (06 §10), as a DTO, unaudited like the report page's other reads |
| Edge Function logs | JSON lines: `ts`, `request_id`, `fn`, `user_id`, `action`, `outcome`, `error_code`, `duration_ms` | no bodies, tokens, e-mails, names, coordinates, message text, wallet references | Cloud: platform default; self-host: ≈ 14 days, the Docker log rotation (01 §14.1; amended Wed 7 Oct 2026, ADD-SEC-RECON: was 30 days) | operators |
| Reverse proxy access log | method, route template, status, duration, `request_id`; **no query string**, no `Authorization`, no body; client IP masked to /16 (IPv4) or /32 (IPv6) by Caddy's `ip_mask 16 32` (01 §7.2; amended Wed 7 Oct 2026, ADD-SEC-RECON: was /24 and /48) | as stated | 14 days (`roll_keep_for 336h`, 01 §14.1; was 30 days) | operators |
| OSRM | access log **off** (coordinates are in its URLs) [V, 09 §3.5] | — | — | — |
| PostgREST / Postgres | errors and slow queries; `log_statement = 'ddl'` (01 §14.1 owns these settings; amended Wed 7 Oct 2026, ADD-SEC-RECON: said `'none'`); no parameter logging | no statement parameters | ≈ 14 days (self-host: the Docker log rotation, 01 §14.1; amended Wed 7 Oct 2026, ADD-SEC-RECON: was 30 days) | operators |
| Realtime | level `error` in production | — | ≈ 14 days (the Docker log rotation, 01 §14.1; amended Wed 7 Oct 2026, ADD-SEC-RECON: was 30 days) | operators |
| Staging platform logs | none outside our own stack (staging is self-hosted, 01 AR-1); our Caddy and service logs follow §19.2 | fictitious data only in staging | as §19.2 | student |
| GlitchTip (app + Edge crashes) | stack traces | `sendDefaultPii: false`; a `beforeSend` scrubber removes e-mails, UUID pairs, coordinates, tokens | 30 days | operators |
| Watchdog: `uptime-probe` runs (GitHub Actions); Uptime Kuma only if the optional VM is used (01 §14.4) | endpoint status codes and the `ops-health` result; Uptime Kuma: endpoint and job heartbeats | none | GitHub's workflow-log retention (90 days by default [I]); Uptime Kuma 90 days | operators |
| WAF: the staging test WAF lane; USJ's WAF in production (added Wed 7 Oct 2026, ADD-SEC-DP) | the requests it blocks or flags: time, method, path, status, the rule that fired, the masked client IP | no request or response bodies; `Authorization`, `apikey` and `Cookie` headers removed; no query string; IP masked as in Caddy's log (/16, /32). In production STI is asked to mask the same fields, and coordinates, message text and tokens if its WAF inspects bodies or WebSocket frames [I] | test lane: 14 days, like Caddy's log; production: STI's retention, asked to be 30 days or less | the student (staging); STI security (production) |

### 19.2 Rules
- Log the member's UUID, never the e-mail, name, coordinates, message text, notes, tokens, `tid`/`oid`, or wallet references (ASVS 16.2.5).
- Structured JSON logging only; user input is never concatenated into a log line (log injection, ASVS 16.4.1).
- Logs are written only to the documented sinks above (ASVS 16.2.3) and are readable only by operators (16.4.2).
- PT-LOG-01 (after a Maestro golden path, including live location, core since S0-58): grep every log sink (the WAF log included whenever the WAF lane runs, §19.1; added Wed 7 Oct 2026, ADD-SEC-DP) and the database dump for the seeded e-mails, names, message texts, tokens and the first four decimals of the route coordinates → 0 hits.

### 19.3 Security events recorded (ASVS 16.3)
Sign-up rejections (reason code), forced re-authentications, session revocations, role changes, setting changes, moderation actions, report-evidence views, dispute decisions, consent changes, exports, deletions, system cancellations after blocks, price approvals, live-session start/stop, every wallet operation, rejected webhook signatures, ledger checkpoints and invariant failures, rate-limit flags, config drift.

### 19.4 Monitoring
- Console "Security" page: sign-up rejections per day, rate-limit and search-volume flags, rejected webhooks, the last ledger checkpoint and invariant status, retention-job results, open disputes past their target, config-check status.
- A pg_cron job that stops running is visible: `ops-health` turns red on a job with no success for three of its periods (`cron_stale`, 01 §14.5), and the watchdog probe `uptime-probe` alerts (Uptime Kuma heartbeats only if the optional Uptime Kuma is used; student answers of 28 Sep 2026, verifier fix).

### 19.5 Incident response (runbook `RB-IR`, in the DG)
1. **Triage:** what, since when, which data (inventory row), which environment.
2. **Contain:** end sessions (one member or all), wallet kill switch, disable a feature flag, rotate the affected secrets all at once, block a key or IP at the proxy.
3. **Preserve:** set legal hold on the related reports and evidence; export the relevant `audit_log` range with its checkpoint hash.
4. **Notify:** STI and USJ as data controller at once; Law 81/2018 has no breach-notification duty [V, 05 §4.1], so the GDPR benchmark target of 72 hours is adopted for informing affected members when their data is involved.
5. **Recover and learn:** fix, retest (§25.6), write the post-mortem, add a regression test.


---

## 20. Privacy (Lebanon Law No. 81/2018, GDPR as the benchmark)

This is not legal advice; it prepares USJ's legal service to decide. Law 81/2018 Part V (Art. 85–109) was read in the SMEX English translation of the Official Gazette text [V, 05 §4.1]; the Arabic text prevails.

### 20.1 Roles
| Role | Competition (now → results) | Production (if USJ adopts) |
|---|---|---|
| Controller | No real personal data is processed (fictitious data only, P-8), so no controller duties arise | **USJ** [U] |
| Operator | The student (staging) | STI |
| Processors / recipients | the free staging host (Oracle Cloud Always Free, else Azure for Students, EU region, or the student's PC behind a tunnel; hosting order of 28 Sep 2026; fictitious data only, 01 AR-2) | Hosting (USJ self-host: none external); Expo Push service; Google FCM / Apple APNs; the traffic-API provider; a licensed e-money partner (extra 6); a map-tile host if not self-hosted |
| USJ DPO (named in USJ's policy of 18 Oct 2022; who it is: e-mail 2, question 3, OQ-EB-45) (added Wed 7 Oct 2026, ADD-SEC-DP) | Nothing to approve: fictitious data only (P-8) | Approves every recipient of §20.6 before personal data reach it; signs off the DPIA-lite (§20.12) |
| USJ RSSI (information-security officer; owner of USJ's 2022 and 2023 policies) (added Wed 7 Oct 2026, ADD-SEC-DP) | Receives the dossier draft if STI asks (BR-12.1) | Validates the dossier; files CoUSJ's row in USJ's « Calendrier de conservation »; keeps the pentest report permanently (§20.14) |

### 20.2 Law 81/2018 → design
| Article | Requirement (short) | Design consequence |
|---|---|---|
| 85 | Applies to all processing; rights cannot be waived by contract | Suspended and banned members keep export and deletion (§6.7); the charter waives nothing |
| 86 | No judicial or administrative decision assessing behaviour may rest solely on automated processing [V, 05 V.1 #13] | Every sanction is a human decision; reliability counts are displayed facts, never an automatic penalty (APP-CONCEPT §2); the earned "Verified" mark is a displayed fact too, a milestone recorded when a member's first trip completes and never removed by any decision, automatic or human, and it gates nothing (§6.1, §20.12; S0-35, S0-38) |
| 87 | Fair collection for specific, explicit purposes; adequate, not excessive | Purpose per column in `data-inventory.yaml`; "not collected" list (§20.5) |
| 88 | Tell the person: controller, purposes, mandatory vs optional, consequences of not answering, recipients, rights; **on each collection form** | The privacy notice (§20.13) and inline text on every form ("Optional — used only for …"); the live-location disclosure (§20.8) says that sharing is required to offer rides and what refusing costs (S0-58) |
| 89 | Data from a third party (the IdP): tell the person what, why, and the right to object | Onboarding lists what we receive from the USJ Microsoft account (name, e-mail, directory identifiers, affiliation if provided; the affiliation is stored for console totals only and never shown, S0-19, S0-37) |
| 90 | Keep data only for the declared period | The retention schedule (§20.7) is the declared period; it goes into the Art. 96 annex |
| 91 | No data revealing health, genetic identity or sexual life without an exception | No health or accessibility field; no free-text field that invites such data; gender not collected in v1 |
| 93 | Take all measures for integrity and security | This section and the dossier are the Art. 93 evidence |
| 94 | Exemptions from declaration: (4) students by educational institutions for educational or administrative purposes, (5) members of an institution for its activities, (7) **prior consent** | Onboarding collects explicit, logged, versioned consent (route (7)); USJ's counsel decides [U] |
| 95–96 | Otherwise a declaration to the Ministry of Economy and Trade listing 14 items, incl. transfers abroad (item 12) | Annex C: a pre-filled Art. 96 declaration; any hosting or processor outside Lebanon listed under item 12 [V, 05 V.3 #9] |
| 97 | Licence for data on penal offences, health, genetics, sexual life | Harassment reports may count as penal-offence data (Law 205/2020): minimal reports, short retention, serious cases routed to USJ's procedure [U] |
| 99–100 | Right to know and to a copy, including access times and purposes; free | Self-service export incl. "who accessed my data" (§20.10) |
| 101 | Correction and erasure within 10 days, free, propagated to recipients | Self-service deletion; blockers designed to clear within 10 days (§20.11); push tokens deleted at the provider side by unregistering |
| 102 | Recourse to the courts | Contact and remedy paragraph in the notice |
| 106–109 | Fines and imprisonment, including for negligent disclosure | Why the RLS matrix is a CI gate |
| 110 | Illegal access to an information system is a crime | The self-pentest targets only our own systems (§25.1) |

The law has no breach-notification duty, no DPO duty and no explicit transfer rule [V, 05 §4.1]; we adopt GDPR practice on those points (§19.5, §20.3).

**Law 81/2018 re-checked (added Wed 7 Oct 2026, ADD-SEC-DP):** still in force as enacted on 10 Oct 2018; a web search on 7 Oct 2026 found no amendment. DLA Piper's Lebanon page, last modified 21 Dec 2022, still reports no data-protection authority, no DPO duty, no breach notice and nothing on transfers [V-2nd, https://www.dlapiperdataprotection.com/?c=LB&t=law]. A draft amendment was discussed with the Council of Europe in 2023 [V-2nd, https://www.coe.int/en/web/cybercrime/-/cybersouth-national-workshop-on-data-protection-for-multiple-lebanese-stakeholders]; its status is [U]. USJ's own policy does name a DPO (§20.14). Re-checked again at B106, and the date goes into the dossier.

### 20.3 GDPR benchmark
| GDPR | Implementation |
|---|---|
| Art. 5(1)(b)(c)(e) purpose limitation, minimisation, storage limitation | Inventory, not-collected list, retention jobs |
| Art. 6 lawful basis | Consent (mirrors Law 81 Art. 94(7)); drivers' live position: necessary to run the trip the driver offers (Art. 6(1)(b) as the benchmark), acknowledged in `consents` as `live_location` (S0-58; DPIA note §20.12) [I]; the wallet ledger under a legal obligation once a licensed partner is involved [I] |
| Art. 7(3) withdrawal as easy as giving | Privacy centre switches; the live-location switch applies to future trips (withdrawing it blocks publishing), since sharing runs the trip under way and has no Stop button (S0-58) |
| Art. 12–22 rights | Access/export, rectification (IdP-sourced fields are corrected at USJ; app fields self-service), erasure, objection (no marketing, no profiling) |
| Art. 25 privacy by design and default | No phone field, no trackers, generic lock-screen text, stops unnamed until acceptance, positions never stored |
| Art. 28 processors | Processor list in the notice; agreements signed by USJ at deployment |
| Art. 30 record of processing | `data-inventory.yaml` exported as the record |
| Art. 32 security | §5–§19 |
| Art. 33–34 breach | RB-IR, 72-hour target |
| Art. 35 DPIA | DPIA-lite (§20.12): location data at scale is on the CNIL list of processing needing one [V-s, 05 §4.2] |

### 20.4 Data inventory (v1; the source of truth becomes `docs/data-inventory.yaml`)
| Table | Personal data held | Purpose | Visible to | Retention | On account deletion |
|---|---|---|---|---|---|
| `auth.users` / `identity_links` / `session_sso` | USJ e-mail, `tid`, `oid`, SSO timestamps per session | Sign-in, membership gate, step-up | system only *(amended Sat 28 Nov 2026, B26, S0-124: system; the USJ e-mail also to the member itself through `get_my_profile` only, never to another member)* | account lifetime; `session_sso` rows removed when their session ends | deleted (ban hash kept only while a ban is active, §13.3) |
| `profiles` | full name (from the IdP); **faculty** (required to finish first run, changeable on the member's own profile; S0-124b of 16 Oct 2026 replaces S0-20); **member role** (`badge`: student / teacher / PSG, from the USJ sign-in only, with `badge_source`; stored for console totals only, S0-19, S0-37, OQ-S12 settled); photo path (X1), status, `is_demo` | Trust inside rides (name, photo, faculty); console statistics (role) | self (name, faculty, photo); ride context (name and photo; faculty only on the person card, never on cards); staff in the console (the role only as aggregates on Stats, never per member, 06 AC-20); **the role is shown to no member** | account lifetime | deleted |
| `profiles.verified_at` (02; the Verified mark, S0-35, stored once since S0-38) | one instant: when the member's first ride, or first drive with at least one completed booking, reached `completed`; no trip id, place or co-rider | Trust inside rides | members in a ride context: the yes/no only (`verified`); the member: the yes/no in the app and the date in their own export (§20.10) [I]; staff: the date, on the audited member detail (06 §9.5); the column is not granted to `authenticated` | account lifetime: set once, never cleared, and not pseudonymised at 12 months, since it holds no trip link (§20.7) | deleted with the profile |
| `profile_private` | preferences (notifications, `accept_invites`, hint dismissed) | App settings | self | account lifetime | deleted |
| `user_roles` | privilege | Moderation and admin | self; admins | while granted | deleted |
| `home_points` (private; as built Thu 24 Dec 2026, S0-124b) | one point, the member's home, if they save one | to pre-fill their start or pickup point | the member only | until removed or account deletion is asked | deleted when deletion is asked |
| `attestations` | 18+ and licence/insurance attestations with text version and time | Eligibility | self | account lifetime | deleted |
| `consents` | purpose, version, granted/withdrawn times | Proof of consent | self; admins | account lifetime + 12 months | pseudonymised proof of withdrawal kept 12 months |
| `vehicles` (X1) | model, colour, plate | Recognition at pickup; price (X3) | ride context (no plate until acceptance) | 12 months after the car is removed | deleted |
| `trip_series` | the weekly rule (weekdays, time, campus, direction, departure pin) | Repeating trips | driver; standing passengers | until stopped + 30 days | deleted |
| `trips`, `trip_stops` | departure pin, stops (exact points), the campus and direction, times, promise | Matching and the trip; the first completed drive with a completed booking sets the Verified mark (S0-38) | §6.3 | exact points nulled at trip + 30 days (as built Sat 26 Dec 2026: a finished trip also loses its route when somebody who held a seat on it is deleted); rows pseudonymised at 12 months | future trips cancelled; past ones pseudonymised, and the deleted driver's pin, route line and own stop points set to null (B43 part 5b) |
| `passenger_requests` | pickup pin, the campus and direction, time needed, note | Matching | owner; matching drivers (V-3) | deleted 7 days after the time needed | deleted |
| `ride_requests` | who asked or invited whom, note, status | Request handling | the two parties | declined/expired/withdrawn: 30 days; accepted: with the booking | withdrawn; the member's own requests as passenger deleted (B43 part 5b) |
| `bookings`, `series_bookings` | passenger, trip, status, locked price, rules snapshot | Seat management, penalties; the first completed one sets the Verified mark (S0-38) | the two parties | pseudonymised at 12 months | future cancelled; past pseudonymised |
| `conversations`, `messages` | message text, quick-reply codes, times | Coordination | the two participants | read-only a week after the trip (168 h); deleted at trip + 30 days unless held | own messages deleted ("message deleted" shown) |
| `reports.evidence` | frozen conversation copy | Moderation | any moderator, every read audited (amended Thu 17 Dec 2026, the student's decision) | report closure + 12 months, unless USJ requires otherwise [U] | kept pseudonymised under legal hold |
| `reports`, `moderation_actions` | category, text, decision, reason, subject hash (bans) | Safety (no input to the Verified mark since S0-38) | §6.3 | 12 months after closure / after the sanction ends | reports against the member kept pseudonymised until closure + retention |
| `blocks` | who blocked whom | Safety | the blocker | until unblocked | deleted |
| `ratings` (X4) | stars, tags | Trust | aggregates only (27 Dec 2026) | account lifetime; the ride, the rater and the times removed 12 months after the ride (B75) | rater link removed; aggregate kept |
| `reliability_events` (X4 counts) | late cancellations, no-shows, late arrivals | Reliability counts (no input to the Verified mark since S0-38) | the subject; counts on ride cards | 12 months rolling | deleted |
| `live_sessions` (core since S0-58) | start/stop times, reason (no positions) | Live map, evidence | the driver; confirmed or boarded passengers while the session is active, unless a block separates them from the driver in either direction; staff, as dispute metadata only, through `admin_get_dispute` (§6.3, §8.2) | trip + 30 days unless a dispute holds it | pseudonymised |
| `arrival_events` | event kind, times, evidence buckets (no coordinates) | Arrival, penalties, release | the two parties; moderator in a dispute | trip + 30 days unless a dispute holds it; the money outcome stays on the ledger | pseudonymised |
| `disputes` | claim, note, decision | Contests | parties; moderators | decision + 12 months | pseudonymised |
| `notifications` | in-app inbox texts | Inbox | recipient | 90 days | deleted |
| `notification_outbox` | recipient, generic text key, ids | Push dispatch | system | sent: 7 days | deleted |
| `push_tokens` | device push token, platform | Push | system | until logout, deletion, or a dead-token receipt | deleted |
| `wallet_*`, `withdrawals` (X6) | balances, holds, ledger, operation references (fictitious in every environment we run) | Money | owner; admins in disputes | financial retention set by USJ legal before go-live [U]; demo data resettable | owner reference replaced by a tombstone id |
| `audit_log` | actor and target ids, action, reason | Accountability | admins (and a moderator, for one report's, contest's or member's trail) | 12 months (money actions follow the ledger) | ids stay as UUIDs of a deleted account (no longer linkable; the report trail shows no id for an actor without a profile) |
| `rate_limit_counters`, `idempotency_keys` | member id, counters, request hashes | Anti-abuse, retries; a moderator sees the day's search counts of a member above the flag count (`admin_list_search_flags`, counts only) | system; moderators and admins for that list | 48 h after the window ends / 7 days [02 §6.13.2, 03 §1.4] | deleted |
| Platform and proxy logs | IP (truncated at our proxy), route, status | Operations and security | operators | §19.1 | expire |
| WAF logs: the staging test WAF lane; USJ's WAF in production (added Wed 7 Oct 2026, ADD-SEC-DP) | masked client IP, method, path, status, the rule that fired; no bodies, tokens or query strings | Perimeter security (ADD-SEC) | operators (staging: the student; production: STI security) | §19.1 WAF row | expire |

### 20.5 Deliberately not collected
Date of birth; national ID; driving-licence or insurance documents or numbers (attestations only); **phone numbers**; gender; health or accessibility needs (Art. 91); contacts; the photo library beyond the one photo picked; background location; live positions at rest; advertising or device identifiers; analytics or tracking events.

### 20.6 Third parties and transfers
| Recipient | What | When | Why | Note |
|---|---|---|---|---|
| Expo Push → FCM / APNs | push token, generic text (a title for the kind; for a trip event also the trip's day and time, and for a message whether it is from your driver or passenger; no name, place, amount or message text; amended Thu 24 Dec 2026, B34, S0-122), `{type, id, url?}`, whose ids are opaque UUIDs (§15.7; amended Tue 1 Dec 2026, B25: it said `{type, id}`) | each push | delivery | Expo keeps payloads in memory and queues only [V, 04 §6.1]; replaceable by direct FCM/APNs [V] |
| Traffic-API provider (Mapbox Directions, only if `traffic.provider = 'mapbox'`, 04 D4-7) | stop coordinates rounded to 3 decimals and a departure time, **never the live position** (critic pass); **no member identifier**; results never stored | key moments a person starts only (publish or edit summary, request or invite preview, Start trip at T−15; the periodic live call was removed, Mapbox Product Terms §1.9) | ETAs with traffic | Server-side call; optional; the free OSRM estimate is the fallback; listed in the notice and in Annex C item 12 |
| Map tiles | the member's IP and the map area viewed | map display | the basemap | Every deployed environment self-hosts its tiles (01 AR-6; amended Wed 7 Oct 2026, ADD-SEC-RECON: "staging uses public OpenFreeMap" contradicted 01). The public OpenFreeMap tiles are only the emergency fallback `map.tiles_source = 'openfreemap'` (01 §9.3, demo only); if it were ever used in production it would need the DPO's approval and a line in the notice |
| Waze / Google Maps (« Naviguer ») | the trip's stop coordinates, handed to the app the driver chose, on the driver's phone | when the driver taps « Naviguer » | turn-by-turn voice guidance | Driver-initiated; no names passed; disclosed |
| Google Maps (« See live traffic », added Mon 28 Dec 2026, B64) | the trip's campus point, a public place, never a member's; Google also sees the phone's network address | when a driver or passenger taps the button; only while `features.live_traffic` is on (off as shipped) | Google's live traffic, which our map does not draw | Member-initiated; no names passed; the notice gets its line before the switch goes on |
| IPT fuel page | nothing personal (a public read) | hourly | fuel price | Attribution; IPT's agreement before go-live [V, PLAN §2.2] |
| MockWallet (demo) | a one-time opaque operation reference | top-up, withdrawal | the demo | Fictitious |
| Licensed e-money partner (production) | opaque link references; the partner does its own KYC | wallet operations | money | The partner shares only references and flags back [V, 10 §0 #8] |
| The staging host (free options only, student answer 28 Sep 2026; hosting order of 28 Sep: Oracle first; 01 AR-2, §5.6.3): Oracle Cloud Always Free, else Microsoft Azure for Students, else the student's PC behind a tunnel | fictitious data | always | the demo backend | Cloud region: an EU region (Oracle: the home region, chosen once at sign-up [V]; Azure: one the subscription allows) [I, chosen before B16]. Oracle's Monitoring sees only host metrics (CPU, memory, network), no content [I]. On the PC, Tailscale Funnel relays the TLS stream without decrypting it [V]; the last-resort Cloudflare Quick Tunnel terminates TLS at Cloudflare, which would then see the (fictitious) traffic [I] |
| USJ's WAF, **only if it is a cloud service** (which WAF: e-mail 2, question 2; added Wed 7 Oct 2026, ADD-SEC-DP) | all traffic after TLS: tokens in headers, coordinates and message text in bodies and WebSocket frames | every request | USJ's perimeter security (ADD-SEC) | Then it is a processor and possibly a transfer abroad: the DPO's approval, Annex C item 12, its region and retention in the notice; STI is asked to mask tokens, coordinates and text fields in its logs (§19.1). An on-premises appliance run by STI is USJ itself, not a third party [I] (index OQ-DP-2) |

**USJ DPO approval (added Wed 7 Oct 2026, ADD-SEC-DP; §20.14):** under USJ's policy of 18 Oct 2022, these rows need the DPO's approval before production sends them personal data: Expo Push → FCM / APNs, Mapbox (only if `traffic.provider = 'mapbox'`), the licensed e-money partner (extra 6), any cloud host or cloud backup target, and USJ's WAF if it is a cloud service. **The student's decision (Wed 7 Oct 2026, index OQ-ST-30): production launches with these services on, and the approval is requested in parallel**: the request goes to the DPO before go-live, and the DG's go-live checklist records its date and status. This departs from the policy's wording, so the Security & Privacy Dossier states it as a risk for STI to accept. If the DPO refuses one, it is switched off by its setting: push off (the in-app inbox still works, 01 §14.6), `traffic.provider = 'none'`, or the wallet's kill-switch. Live location (core since Thu 8 Oct 2026, S0-58) adds no recipient: positions travel only through the self-hosted Realtime and are never stored. Its DPIA note (§20.12) goes to the DPO under the same rule (production on, the sign-off requested in parallel); a refusal makes sharing optional again (index OQ-EB-12's fallback), and the kill switch `features.live_location` turns it off at once. No approval is needed for the self-hosted tiles, the IPT page (nothing personal), MockWallet (fictitious) or the Waze / Google Maps hand-off, which happens on the driver's phone at the driver's tap [I; listed for the DPO anyway]. During the competition the staging host holds fictitious data only (P-8), so nothing needs approval yet. The list is also Annex C item 12 and a line of the DG's go-live checklist.

### 20.7 Retention jobs (`pg_cron`, nightly, times in UTC; each job takes `p_now`)
| Job | Rule |
|---|---|
| `private.job_retention_chat` | conversations read-only a week after the trip (168 h; S0-126, as built in B35) (a state, enforced by `send_message`); messages and conversations deleted at trip + 30 days unless an open report or contest holds them; a held thread 30 days after its last report closes (02 §10.1; amended Wed 23 Dec 2026, B43 part 7b) |
| `private.job_retention_locations` | trip + 30 days: null the exact coordinates of `trip_stops`, the departure pin of past `trips`, and past `passenger_requests` pins (keep the place, campus and km); delete `passenger_requests` 7 days after the time needed |
| `private.job_retention_requests` | delete declined, expired and withdrawn `ride_requests` after 30 days |
| `private.job_retention_trip_events` | delete `live_sessions` and `arrival_events` at trip + 30 days unless a dispute or report holds them |
| `private.job_pseudonymise_history` | at 12 months, replace member ids on trips and bookings with tombstones (aggregates for Impact USJ survive); take the ride, the rater and the times off their ratings (B75) |
| `private.job_retention_notifications` | inbox rows after 90 days; sent outbox rows after 7 days |
| `private.job_retention_moderation` | closed reports and their evidence after 12 months unless held; expired sanctions after 12 months; lifted bans' subject hashes at once |
| `private.job_retention_reliability` | events older than 12 months |
| `private.purge_audit_log` *(as built Sat 26 Dec 2026, B43; its own step of the privacy-retention job; the nightly check of `job_runs` stays in `private.job_retention_audit`)* | `audit_log` rows older than 12 months (except money actions, `wallet.*`, the newest row, and an `account.deleted` row while that member still has consent records, added Sun 27 Dec 2026), after writing a checkpoint hash |
| `private.job_purge_counters` | rate-limit counters 48 h after their window ends (amended Fri 13 Nov 2026, B11b cross-check); idempotency keys after 7 days |
| `private.job_retention_exports` *(as built Tue 22 Dec 2026, B43 part 7; 02 §10.1)* | export files and rows (§20.10): a ready export is expired at `expires_at`, its file removed by the hourly Edge Function `export-sweep`, its row deleted 30 days after `expires_at`; a failed export's row deleted 30 days after its request (the student's decision, 23 Dec 2026); `session_sso` rows of ended sessions |
| `private.job_retention_standing_seats` *(as built Thu 24 Dec 2026, B37 part 3c; 02 §10.1)* | the standing weekly seat (§20.10): an ended seat's `pickup_point` is removed 720 hours after `ended_at`; its row is deleted 12 Beirut calendar months after it (the bookings that named it lose `series_booking_id`); a live seat is never touched |
| `private.job_retention_signin_log` *(Thu 24 Dec 2026, B43)* | the sign-in service's log (`auth.audit_log_entries`: names, e-mails, addresses) after 30 days (§20.14; 01 §14.1) |

*As built Thu 24 Dec 2026, B43:* `private.job_retention_moderation` keeps a report while its trip has an open contest or its held chat exists, and a sanction while an open report names it; a lifted ban's subject hashes already go at the lift. The consents of deleted members have their own step, `private.job_retention_consents`, 12 Beirut calendar months after the `account.deleted` audit row.


Tests T-RET-01..10: back-dated fixtures, run the job with `p_now`, assert counts; a held item survives; a job run twice changes nothing more.

This schedule goes to USJ's RSSI as CoUSJ's row in USJ's « Calendrier de conservation » (§20.14; added Wed 7 Oct 2026, ADD-SEC-DP).

### 20.8 Consent, attestation and notice texts (English; i18n keys; versioned)
Each text has a version id (`<key>@v1`); a new version re-asks. Consents are stored in `consents(user_id, purpose, version, granted_at, withdrawn_at)`.

*As built Thu 24 Dec 2026 (B43):* `privacy@v2` of the demo (staging and local) adds the home point, how long it is kept and what a lock-screen notification shows. Its migration does not re-ask: members stay onboarded and their consent record keeps the version they accepted, because the published notice says the app does not yet ask again. A publish by an admin still re-asks (06 §12).

*As built Thu 24 Dec 2026 (B43):* `privacy@v3` of the demo (staging and local) is published with the delete screen: it says how to delete an account, what happens and what stays, the faculty line no longer says a member can remove it, reports, moderators' decisions and deleted accounts' consent records are listed as removed after 12 months, and the backup line says download files are left out. It does not re-ask, as `privacy@v2`.

*As built Sat 26 Dec 2026 (B43):* `privacy@v4` of the demo corrects what v3 says is removed automatically (the 30-day, 90-day and 12-month removals now on main, the audit log included), the kept list, the download line and the deletion confirmation. It does not re-ask.

*As built Mon 28 Dec 2026 (B43):* `privacy@v5` of the demo adds the line about the emergency screen and Share trip details and the lines about savings records; it is landed only when the emergency extra is switched on.

*As built Sat 2 Jan 2027 (B43):* `privacy@v6` of the demo adds the approved sentences for ratings, car details, saved rides, the offline trip card, notification choices and the traffic link; it is landed only when those extras are switched on.

*Amended Sat 28 Nov 2026 (B24; the student's answer Q84 (d)): the first texts are charter version 1 and privacy notice version 1, stored as `charter@v1` and `privacy@v1` (02 §6.1.8's `legal_documents.version`); the `terms@v1` and `privacy@v2` ids in the table below are replaced by them. The current version of the charter, the privacy notice, the live-location notice and the wallet terms is their newest published `legal_documents` row; `age_18_plus@v1`, `driver_licence_insurance@v1`, `location_pin@v1` and `notifications@v1` are constants in the database (`private.attestation_version`, `private.consent_version`). A grant must name the current version; a withdrawal records the version of the grant it closes.*

| Key | When | Text (current version) |
|---|---|---|
| `onboarding.privacy_summary` (`privacy@v2`; v2 Thu 8 Oct 2026, S0-58: the required-to-drive line) | first run, and again after the new version | "CoUSJ is a carpool service for the USJ community, operated for USJ [controller name and contact, set at deployment]. It covers every USJ campus: each trip goes between a member's area and one USJ campus, to it or from it. We use the name from your USJ account, and the trips, requests and messages you create (with the campus they go to or from), only to run carpools between members. Required: your USJ sign-in and the trip details you enter; to offer rides, your live position while you drive a trip, shown only to that trip's passengers from Start trip until the trip ends, and never stored. Optional: your faculty, your photo, your car, notifications and location for pins. If you skip an optional item the app still works. Other members see your full name only inside rides (search results, requests, invites, the trip page and chat; the map and the stop list show your first name and the initial of your family name). After your first completed trip, as a passenger or as a driver who took at least one passenger, a "Verified" mark shows next to your name, and it stays. Your faculty, if you add it, appears only on your profile card in a ride. We never show your USJ status or role in the app, and we keep it only for anonymous statistics. We never show your phone number and we never store your live position. You can download or delete your data at any time in the Privacy centre. Full privacy notice: [link]." |
| `onboarding.idp_data` | first run | "From your USJ Microsoft account we receive: your name, your USJ e-mail address, your directory identifiers, and your affiliation if USJ provides it (never shown in the app; kept only for anonymous statistics). We do not receive your password." |
| `onboarding.age_18` (`age_18_plus@v1`) | first run | "I confirm that I am 18 or older." *Amended Sun 11 Oct 2026 (S0-77): shown as the charter step's button, "I'm 18 or older and accept the charter"; the attestation's text version follows that wording (open: a v2 text).* *S0-78, the same day: a tick box, "I'm 18 or older", on the one first-run page (M06), beside "I accept the terms and conditions".* |
| `onboarding.charter` (`terms@v1`) | first run | Key rules: carpooling here is cost sharing between members, not a taxi service: you join trips that drivers already make to or from a USJ campus, and no driver is ever sent to fetch anyone; be respectful; no harassment; don't record or share another member's position, route or pickup point; report problems in the app; misuse leads to a warning, a suspension or a ban. |
| `driver.attestation` (`driver_licence_insurance@v1`) | before the first publish | "I hold a valid driving licence and valid insurance for the car I drive with CoUSJ. I will not drive other members otherwise." |
| `location.pin_explainer` (`location_pin@v1`) | first tap on "Use my location" | "CoUSJ can use your location once to place the pin near you. We store only the pin you confirm, never your location history. You can also drop the pin by hand." → then the OS prompt *As built, Wed 23 Dec 2026 (B43):* after a withdrawal the app asks again with `pin.consent.again.*` ("Use your location again?" / "You turned this off in Privacy. Agree to let CoUSJ use your location to place pins and on the home map again. We store only the pin you confirm."), recorded as `location_pin@v1`; this wording adds the home map. |
| `pin.departure_hint` | placing a departure pin | "Signed-in USJ members who search this route will see this pin. Choose a nearby corner or landmark rather than your front door." + up to three nearby named places *S0-100 (Tue 13 Oct 2026): shown with S0-92's rule (open the first 3 times, then an "About this point" row), it reads "Choose a nearby corner or landmark rather than your front door. People searching for your trip see this exact point." (no "Tip:": 07 §8.3; S0-160)* |
| `pin.pickup_hint` | placing a passenger pin | "Drivers going your way will see this pin and your name. Choose a nearby corner or landmark rather than your front door." *S0-96: no longer shown on M24 (the sheet has no caution line, the student's trim); M17's `pin.search_pickup_hint` covers the point, and drivers see only an area (V-3).* |
| `pin.search_pickup_hint` (S0-92) | placing a pickup or drop-off point to search (M17) | "Choose a nearby corner or landmark rather than your front door. Your driver and passengers see this exact point; people searching for this trip see only an approximate spot near it." (no "Tip:": 07 §8.3; S0-160) *S0-95: the last words read "…see only an approximate area around it."* |
| `publish.visibility_notice` | publish screen | "Your route, your departure pin and the stops are visible to signed-in USJ members searching for this campus, direction and time. Stop names are shown only to people in your car." |
| `notifications.explainer` (`notifications@v1`) | after the first request or publish | "Get a notification when someone requests, accepts, changes or cancels a ride, and before departure. Lock-screen texts never show names or messages." |
| `live.disclosure` (`live_location@v2`, core since S0-58; v1 was the X2 opt-in) | before the first publish (either direction) and after a new version, as the consent; at Start trip for a published trip whose consent was withdrawn; and right before the OS location prompt while the permission is not yet granted on the device (Play's prominent disclosure) | "To offer rides, you share your live location while you drive. Only the booked passengers of the trip see your position on the map, from when you tap Start trip until the trip ends: arrival at the campus, the last drop-off, or the time limit (30 minutes after the planned arrival, and never more than 2 hours). During the trip only, the app keeps using your location when it is in the background or the screen is off. Your location is sent live and never stored. During the trip your phone also uses your location, on the device only, to detect arrival at the campus; only the 'arrived' event is sent, never the position. If you don't accept, you can still ride as a passenger, but you can't offer rides. If your phone's location is off during a trip, the trip still goes ahead and your passengers see that your location isn't shared. You can withdraw this in the Privacy centre; it then applies from your next trip." [adapted from 09 §3.6 and 12 §4.4; amended Thu 8 Oct 2026, S0-58: a statement, not a question, and no "stop it at any time"] *S0-103 (Tue 13 Oct 2026): shown in a sheet titled "Live location while you drive" (05 M38), the text verbatim in a box that scrolls, with "Share my location" / "Not now"; the title is UI copy, not part of the versioned text.* |
| `live.passenger_notice` | first time a passenger opens a live map | "The driver's position is shown to you only for this trip. Don't record or share it." |
| `photo.explainer` (X1) | adding a photo | "Optional. Your photo is shown only to members in a ride with you. We remove location and camera details from the file." |
| `wallet.test_mode` (X6) | first wallet screen | "TEST MODE — fictitious money. No real money is used in this demo. In production, balances would be held by a licensed e-money institution, never by USJ." |
| `deletion.confirm` | before deletion | "Deleting your account removes your profile, trips, requests, messages, car, photo and settings. We keep only what we must: money records in pseudonymous form, and reports about you under review until they are closed. You can sign in again later with a fresh, empty account." |

### 20.9 Privacy centre (in the app, Phase 2 core)
- What we hold (a summary per category of §20.4) and who can see it.
- Consents with switches: location for pins, notifications (links to OS settings), live location (required to offer rides since S0-58: switching it off blocks publishing, a published trip not yet started asks again at Start trip, and it never stops a trip under way). *Amended Thu 24 Dec 2026 (the student): no photo switch and no photo consent record; the photo is optional, one line explains it before it is added, and Remove photo takes it away.*
- Download my data (§20.10).
- Delete my account (§20.11), showing blockers first. *(Superseded by S0-143, Fri 16 Oct 2026: deletion can always be started; what is still open schedules it.)*
- Blocked members list (unblock).
- Links: the privacy notice, the charter, the contact and safety page.

### 20.10 Export
- `export-my-data` Edge Function: JWT verified; 1 per 24 h; `audit_log` `export.requested`.
- Contents: profile, attestations, consents, vehicles (X1), trip series, trips (as driver), bookings and requests (as passenger), messages of my conversations, notifications, ratings I gave and the aggregate I received (X4), my reliability events (X4), reports I filed (status only), moderation actions about me, my disputes, my wallet history (X6), and **"who accessed my data"**: the `audit_log` entries where an admin or moderator read my private data or wallet history, with the time, the staff **role** and the stated reason, never the staff member's name or id (that would expose moderators to retaliation; critic pass) (Law 81 Art. 99) [V, 05 §4.7]. *As built Thu 24 Dec 2026, B43:* staff reads of a report the member filed are listed only while the report is kept.
- Format: one zip (a JSON file plus a readable HTML summary), stored for 24 h in the private `exports` bucket and handed to the app as a 15-minute signed URL; the app saves it through the OS share sheet (no e-mail, no public link). Same design as 01 §11, 02 §6.1.10 and 03 §4.10.

### 20.11 Account deletion: settle first, then delete

**Amended (S0-143, Fri 16 Oct 2026):** account deletion **can always be started**, after Apple's guideline 5.1.1(v) ("apps that make it unnecessarily difficult for someone to delete their account will not pass review", research 13): on M61 **Delete my account** is no longer disabled by blockers, only by the typed USJ e-mail (S0-126); after the step-up sign-in the deletion starts at once; what settles on its own (a trip in progress, an open dispute, an unsettled hold, a pending top-up or withdrawal) **schedules** the deletion, which then completes automatically when the last of them clears; the page shows the **expected completion date** where one is known (`release_at`, `clears_at`); a **confirmation** is given when the deletion is done; the "what is kept" text (`deletion.confirm`) also names the ratings given (kept without the rater) and the pseudonymised trips and bookings (03 §3.18 step 3). **Open, settled when M61 is redrawn on the S11-Privacy board before B43:** how the member's upcoming seats and trips as a driver are handled (cancelled at once under the normal cancellation rules, with the fee or mark shown before confirming, proposed; or the deletion waits for them); a remaining wallet balance (X6); what the member sees and can still do between the start and the completion (signed out at once, or a "deletion scheduled" page; whether a driver can still finish a trip in progress, with live sharing kept until it ends (S0-58), and whether a party can still answer an open dispute, since 03 §3.18 step 3's `deleting` status refuses every RPC); the confirmation's channel for a scheduled deletion; how the existing bounds apply (08 §20.11: disputes decided within a 5-working-day target, every blocker cleared within the 10 days of Law 81 Art. 101, which also bound the "deletion waits for them" option). The web-request path (an admin runs `svc.delete_account`) also ends with a confirmation to the requester.
1. `get_deletion_blockers()` [03 §1.2] lists what must end first, each with its expected date:
   - upcoming bookings as a passenger and upcoming trips as a driver (the member cancels them in the app; normal cancellation rules apply);
   - open requests and invites (withdrawn automatically at step 3);
   - active holds (they settle when their windows pass) (X6);
   - a positive wallet balance (withdraw it; the US$1 minimum is waived for this final withdrawal) and pending withdrawals (X6);
   - open disputes where the member is a party (decided within the 5-working-day target).

   The design aims to clear every blocker within the 10 days of Law 81 Art. 101; a blocker older than 10 days that depends on USJ (for example a dispute awaiting a moderator) is flagged on the console.
2. Step-up re-SSO (§5.9) and the confirmation text (§20.8).
3. `delete-my-account` (one transaction where possible, then Storage and Auth clean-up with retries): mark `profile_private.account_status = 'deleting'` (02); end all sessions; unregister push tokens; withdraw open requests and invites; delete `profile_private`, attestations, vehicles, Storage objects (photos), passenger pins, future series, blocks in both directions and own messages; keep a pseudonymised consent-withdrawal proof; pseudonymise past trips, bookings, live sessions, arrival events, disputes and ratings; replace the wallet owner reference with a tombstone id; keep reports about the member under legal hold with a pseudonymous subject; keep the ban hash only if a ban is active; delete `identity_links`, then the auth user; write `account.deleted` to `audit_log`.
4. Signing in again with SSO creates a fresh, empty account (unless a ban is active).
*Amended Thu 24 Dec 2026 (B43; the student's decisions of 23 and 24 Dec; built in parts): completion is `svc.delete_account`, one transaction, with no Edge Function and no `account_status = 'deleting'` (the request only schedules; the completion deletes at once). It also deletes the sign-in account (`auth.users`, its sessions and identities), the sign-in service's own log entries of the member (`auth.audit_log_entries`) and a half-done sign-in (`auth.flow_state`). Built with `svc.delete_account` (part 5b): the keyed one-way code (no name, no e-mail address) of a suspension still running when the member is deleted, kept until it ends. Decided and built in the next parts, which must land before anything calls `svc.delete_account`: the code for an open report on the tenth day (until the report is closed and, if it leads to a suspension or a ban, for as long as that stands), and the day-10 job that calls the function (the completion may come earlier when nothing holds the member back). A ban's code stays as the ban left it. Signing in again creates a fresh, empty account unless such a code exists. The privacy notice must say so (the student's legal text).*
*Amended Sun 27 Dec 2026 (B43; the PC manager under the student's delegation, 26 Dec): a member who cannot sign in has the request recorded by `private.operator_request_deletion(user_id, reason, ticket, confirm)`, run on the server only. There is no console function and no API: the request ends the member's trips at once and cannot be undone. It shares one helper with `request_account_deletion`, so the effects, the sign-out, the push clean-up and the seven-day floor are the same (one exception: with no signed-in caller, the block check on notices does not run, so someone who had blocked the member is still told that a trip or seat is off); it refuses an unknown id and any staff account; without the confirm value `record` it reports and rolls back; the audit row `account.deletion_recorded_by_operator` holds the reason and the ticket. Identity is proven by the member's USJ sign-in and a notice goes to the account's USJ address first ([runbook](../runbooks/deletion-requests.md)).*
- **Web deletion resource** (Google Play requires a web link through which a user can request deletion; "customer service emails, or submission forms" are accepted ways [V, https://support.google.com/googleplay/android-developer/answer/13327111, read 28 Sep 2026]): a **static page** `https://www.<domain>/delete-account` that names CoUSJ as on the store listing, explains the in-app path (Profile → Privacy → Delete my account) and gives the `support.contact_email` address for members who no longer have the app; a request received there is recorded by an operator on the server through the same deletion flow after an SSO check of the requester (amended Sun 27 Dec 2026, above; it was an admin running `svc.delete_account`). No SSO web deletion flow in v1 (the console is staff-only; critic pass: this replaces the undefined console route `/delete-account`). Built in B43 with the other `www` static pages.
- Tests PT-PRIV-02 (every table, Storage and push tokens are clean afterwards; the only survivors are the pseudonymised rows listed), T-DEL-01..06 (each blocker blocks, *superseded by S0-143: each kind schedules or settles the deletion and none refuses it, rewritten at B43*; waived minimum withdrawal; suspended and banned members can delete).

### 20.12 DPIA-lite (Annex E of the dossier)
Following the CNIL method: (1) description of the processing and the data flows (§3, §20.4, §20.6); (2) necessity and proportionality (purposes, minimisation, retention, rights); (3) risks to people, taken from §4.2 (home inference, stalking, harassment, location, money), each with likelihood and severity before and after; (4) measures (this section's controls); (5) residual risks (§4.3) and the sign-off by USJ's DPO (USJ policy of 18 Oct 2022, §20.14; amended Wed 7 Oct 2026, ADD-SEC-DP).

**DPIA note: the earned "Verified" mark (S0-35, Fri 2 Oct 2026; revised the same day for S0-38).** (1) *What:* a yes/no next to a member's name in ride contexts, true once they have completed one ride (a booking that reached `completed`) or one drive with at least one `completed` booking (03 DL-19), and kept for good. It is stored once, as a timestamp (02's `profiles.verified_at`) set by the transition that completes the first qualifying booking or trip and never cleared; no trip id, history or reason is stored with it (P-4). (2) *Necessity:* it replaces "USJ verified" on every member (S0-19), which said only what every member already is, with a "has completed a trip on CoUSJ" signal; storing one instant lets it outlive the 12-month pseudonymisation of trips and bookings without keeping them longer (S0-38). (3) *Risks:* revealing a no-show or a sanction to other members; profiling; the date read as a trip history. (4) *Measures:* nothing removes the mark, so its absence means only "no completed trip yet" and never signals a no-show or a sanction (RR-9 retired, OQ-S14 withdrawn); members receive only the boolean `verified` (no date; PT-BOPLA-01..05), and the column is not granted to `authenticated`; it shows only in ride contexts (no directory, BR-05.2); it gates nothing (§6.1, Art. 86); staff see the date only, on the audited member detail (06 §9.5). (5) *Residual:* the boolean says that a member has completed at least one trip, which is its purpose; the first-trip date is kept for the account's lifetime and deleted with the profile (§20.4), a single instant with no trip, place or co-rider [I]; the 12-month lapse of OQ-S15 is gone (withdrawn).

**DPIA note: mandatory live location for drivers (S0-58, Thu 8 Oct 2026).** (1) *What:* the driver's position (latitude and longitude rounded to 4 decimals, accuracy, heading; L-4), sent live to the booked passengers of the trip they drive, from the driver's Start trip until the trip ends (L-5), in both directions; required to offer rides; never stored (no coordinate column, no trail, no log, no third party: the self-hosted Realtime only). Passengers never share theirs (L-10). (2) *Necessity:* it runs the trip the driver offers: the passengers' pickup range and its live updates, the "Running late" status against the driver's promise, and arrival detection at the campus for the late-arrival rule (B38c). Before Start trip the range comes from the route, so a trip without sharing still runs. Legal basis: necessary to run the trip the driver offers, acknowledged in `consents` (§20.3); until S0-58 it was an optional opt-in (extra 2). (3) *Risks:* no per-trip opt-out and no Stop during a trip; the driver's home inferred from where a trip starts; a passenger following the driver during or after the trip; a screenshot of the position (RR-3); pressure on drivers who would rather not share. (4) *Measures:* L-1..L-10; the consent asked at the first publish with what refusing costs (Law 81 Art. 88, §20.8), withdrawable for future trips; sharing only from the driver's own Start trip tap (never before T−15); the start-zone mask, which hides the car while it is still near its start; the stop rules and the hard cap, with the last drop-off ending trips from a campus, so the drive home is never shared; a new topic on every roster change; no moderator, admin or server access; no penalty for not sharing (only the arrival promise counts); the kill switch `features.live_location`. (5) *Residual:* a booked passenger sees the driver's position for the length of one trip and may screenshot it (RR-3, the charter); a driver who does not accept cannot offer rides, which is the stated condition; if USJ refuses mandatory sharing (index OQ-EB-12), sharing becomes optional again. The DPO signs this note off with the DPIA-lite; production launches with it while the sign-off is requested in parallel, as for the outside services (§20.6, index OQ-ST-30).

### 20.13 Privacy notice outline (English; Annex A)
1. Who we are (controller) · 2. Data we collect and data received from your USJ Microsoft account (what is optional: faculty, photo, car; the affiliation kept only for anonymous statistics and never shown) · 3. Why we use it (carpools between members' areas and **any USJ campus**, in both directions; the campuses offered are the ones USJ opens, listed in the app, and the list may change without a new notice because it is configuration, not a new purpose [I; USJ legal confirms, OQ-S2]) · 4. Required vs optional, and what happens if you skip an item · 5. Who can see what (members in ride contexts, moderators, admins, processors), including how the "Verified" mark is earned and that it is kept (S0-35, S0-38) · 6. Location (pins; the live map, required of drivers while they drive a trip since S0-58; arrival detection; nothing stored) · 7. Phone numbers (never shown, never collected) · 8. Messages, reports and moderation · 9. The wallet (test mode now; a licensed partner in production) · 10. How long we keep data · 11. Security · 12. Hosting, processors and transfers outside Lebanon · 13. Your rights and how to use them (copy, correction, deletion, objection; free; within 10 days) · 14. Age (18+) · 15. Changes and contact, and your right to go to court. Items 1, 3, 4, 5 and 13 are the Art. 88 minimum [V, 05 §4.8].

### 20.14 USJ's own policies → design (added Wed 7 Oct 2026, ADD-SEC-DP)
The addendum asks for compatibility with « les exigences applicables en matière de protection des données » (ADD-SEC). Besides Law 81/2018 (§20.2), USJ has published two policies of its own, and a staff confidentiality commitment (the table's last row). **Working assumption, asked in e-mail 2, question 3 (index OQ-EB-45):** the applicable requirements are Law 81/2018 and these two policies; until USJ answers, we comply with both and list every third-party service for the DPO's approval. Both policies cite internal documents that are not public, CISO-PL-01 (information security) and CISO-PL-08 (destruction); the same question asks for them [U].

| USJ policy | What it requires [V] | Design consequence | Where |
|---|---|---|---|
| « Politique de protection des données dès la conception et par défaut » (University Council, 18 Oct 2022; owner: the RSSI) [V, https://www.usj.edu.lb/universite/pdf/Politique_de_protection_des_données_dès_la_conception_et_par_défaut.pdf] | Privacy by design and by default: minimisation, pseudonymisation, protective defaults | Already the design: P-4, the inventory and its CI check, the not-collected list, optional items off by default, pseudonymisation at 12 months | §0.2, §20.3, §20.4, §20.5, §20.7 |
| same | Personal data may not be placed in any third-party or cloud solution **without the DPO's agreement** (p. 3) | Every recipient that receives personal data is marked for DPO approval; the request goes before go-live and is tracked in the DG's go-live checklist. By the student's decision (Wed 7 Oct 2026, index OQ-ST-30) production starts with them on while the approval is pending, a deviation the dossier states for STI to accept; a refusal switches each one off by its setting | §20.6, §20.1 |
| « Politique de conservation des données » (22 Feb 2023; owner: the RSSI; ISO 27001:2013) [V, https://usj.edu.lb/ar/pdf/PolitiqueConservation.pdf] | Each kind of data has a period in USJ's « Calendrier de conservation » | CoUSJ's schedule (§20.7) is handed to the RSSI as one CoUSJ row (below) | §20.7 |
| same | Backup tapes are kept **5 years** and are not purged of single records, because that is « extrêmement complexe » (p. 3) | Conflicts with the 10-day erasure of Law 81 Art. 101 (§20.11) if CoUSJ's database lands on those tapes: handling below | 01 §13.1 |
| same | Audit reports, **intrusion tests** included, and incident reports are kept **permanently** (p. 5) | The self-pentest report (§25) and every RB-IR post-mortem (§19.5) are self-contained records with fictitious data only and no secret; they go to the RSSI at handover | §25.5, §19.5 |
| Staff personal-data confidentiality commitment (University Council, 23 Feb 2022; cites Law 81/2018 and the GDPR) [V, research 01 R12, https://www.usj.edu.lb/pdf/conf-pers.pdf] (row added Wed 7 Oct 2026, ADD-SEC-DP) | Staff who handle personal data commit to keep it confidential | Moderators and admins sign it before a console role is granted; that USJ requires it of them is our reading [I]; recorded in the DG go-live checklist and AG 09 (b) | §13.1; 06 §5.7, §9.6 |

**Backup tapes and erasure (Art. 101).** Default (asked of STI at go-live, index OQ-DP-1): CoUSJ's production backups stay in CoUSJ's own encrypted repository on a USJ target with the retention of 01 §13.1, and the CoUSJ VM is left out of USJ's 5-year tape rotation. If STI puts the VM on the tapes anyway: (1) the privacy notice (§20.13 item 10) says that deleted data stay on USJ's encrypted backup tapes, unused, until the tapes are destroyed after 5 years; (2) `restore.sh` re-runs every deletion recorded after the backup's date (01 §13.1), so a restore never brings a deleted account back; (3) the DPO is told before go-live. Deleting a single record inside a tape is not attempted.

**CoUSJ's row for USJ's « Calendrier de conservation »** (the format follows USJ's calendar once it is received; the values are §20.4's, §20.7's and 01's):

| Data (CoUSJ) | Retention | Then |
|---|---|---|
| Account and profile (name, USJ e-mail, `tid`/`oid`, settings, photo, car) | the account's lifetime; deleted within 10 days of a deletion request (Art. 101) | deleted (§20.11) |
| Chat messages | read-only a week after the trip (168 h); trip + 30 days | deleted, unless a report holds them |
| Exact pins and stops | trip + 30 days | coordinates nulled |
| Trips and bookings | 12 months | pseudonymised |
| Reports, evidence, sanctions | 12 months after closure or after the sanction ends | deleted |
| Consents | account lifetime + 12 months | pseudonymised proof kept 12 months, then deleted |
| `audit_log` | 12 months (money actions follow the ledger) | deleted after a checkpoint hash |
| Access and service logs (Caddy, containers, the WAF test lane) | 14 days | rotated out |
| Sign-in log (`auth.audit_log_entries`), GlitchTip errors | 30 days | deleted |
| Production backups | 30 days of point-in-time recovery + 12 monthly dumps (01 §13.1) | expired by the backup job |
| Wallet ledger (extra 6) | set by USJ legal with the partner (OQ-S6) | pseudonymised at account deletion |
| Self-pentest report, incident post-mortems | permanent (USJ policy, above) | kept by the RSSI |

---

## 21. Store policies (built as if both reviews will happen)

| Requirement | Source | Our implementation |
|---|---|---|
| Sign in with Apple not required for an education app using institutional accounts | Apple 4.8 [V, 05 V.1 #23] | SSO only; stated in the review notes |
| In-app account deletion (not only deactivation) | Apple 5.1.1(v) [V] | §20.11 |
| Account deletion in the app **and** a web link, declared in Data safety | Google Play [V, 05 V.1 #24] | §20.11 web route |
| Purpose strings that describe the use; easy consent withdrawal | Apple 5.1.1(ii) [V] | §20.8 texts; privacy centre |
| The app must not require location or notifications to work | Apple 5.1.2(i) [V, 09 §2.2] | Manual pins; in-app inbox; the OS location permission is never required: a driver who refuses it still drives, without sharing (S0-58; only the in-app consent is a condition of offering rides) |
| Location consent before use; no emergency services built on location APIs | Apple 5.1.5 [V, 09 §2.2] | Just-in-time explainer; « Urgence » uses `tel:` links and the share sheet, with no monitoring promise (APP-CONCEPT §2) |
| Background location mode only for its intended purpose | Apple 2.5.4 [V, 09 §2.2] | Only during a trip the driver started (Start trip; core since S0-58, B38a); steps and the iOS simulator video (G-C, B48) in the review notes |
| UGC: a filtering method, report, block, published contact | Apple 1.2 [V, 07 B.1 #13] | §9.4 filter; report and block everywhere; the in-app « Contact & safety » page with USJ's moderation contact [U] |
| UGC with identified users: in-app report; 1:1 interaction: in-app block | Google Play UGC policy [V] | Same |
| Location via a foreground service only when user-initiated and stopped after use; FGS declaration with a video; prominent in-app disclosure; Data safety "precise location, ephemeral, required for drivers during a trip they drive" (S0-58; was "optional") | Google Play [V, 09 §2.1] | §8 L-1, L-5; `live.disclosure`; the demo clip doubles as the declaration video; the declaration draft is part of the core gate G-C (B48) |
| Precise-location declaration (opens Nov 2026, mandatory from 27 Jan 2027 for the targets it covers) | Google Play [V, 09 §1.2] | Drafted for USJ's first upload, in the core gate G-C (B48; S0-58); whether it binds a target-36 app is [U] |
| Notification permission asked in context (Android 13+) | Android [V, 04 §6.2] | After the first request or publish |

---

## 22. The fictitious-data rule

### 22.1 What the demo contains
- About 40 fictitious members (students, teachers, PSG) and about 60 trips, each between a member's area and one USJ campus, to it or from it (APP-CONCEPT §1, §2 as amended on 2 Oct 2026; section 02's seed owns which campuses and areas are used).
- Mock-ups, screenshots, clips and personas shown outside the code (store listings, the pitch, the dossier) show students only, and on-screen copy says "USJ community", never "students" (S0-18); the seed and the tests keep the mix of students, teachers and PSG.
- Names from curated lists of common Lebanese first names and surnames, checked against a denylist of prominent public families so no persona resembles a public figure [V/I, 05 §8.1]; e-mails `firstname.lastname@demo.usj.test` (`.test` is a reserved top-level domain [I, RFC 2606]).
- Photos (X1): initials or illustrated avatars only; no AI-generated faces, no stock photos.
- Plates (X1): the sentinel letter `X` plus digits and a DEMO badge, so no plate matches a real car's format letter [V/U, 05 §8.1].
- No phone numbers at all.
- Pins and stops on public places (junctions, landmarks, campus gates), never on residential buildings; jittered deterministically.
- Messages from a template bank; wallet money only in the MockWallet; fuel prices real (public, not personal) or fixtures.
- Every seeded row carries `is_demo = true`.

### 22.2 Guards
- `supabase/seed/seed.ts` is deterministic (fixed faker seed) and refuses any target other than the local stack or `SEED_TARGET=staging-demo` [V, 05 §8.2]; T-SEED-01/02.
- Production rejects demo tenants, the `.test` domain, the Keycloak provider and the MockWallet (config check, hooks B1/B3/B6).
- Production data is never copied to local or staging; separate projects and keys.
- Nothing is created or changed in USJ's real Entra tenant, and no real USJ account (not even the student's own) is used for testing (APP-CONCEPT §2).

### 22.3 PII scanners (gitleaks custom rules, pre-commit and CI)
- Lebanese mobile numbers: `(\+961|00961|0)?\s?(3|70|71|76|78|79|81)\s?\d{3}\s?\d{3}` [V, 05 §8.3].
- Real USJ addresses: `[A-Za-z0-9._%+-]+@(net\.|hdf\.)?usj\.edu\.lb`, allowlisted only in `docs/brief/` (the brief names the organiser's address) and in configuration files that list domains without a local part.
- Real-format plates in `supabase/seed/` and `**/fixtures/`: `\b[BGYONSTKZ]\s?\d{3,6}\b`.
- Allowlist: the sentinel patterns only.

### 22.4 Media
Screenshots and videos come only from the staging demo, which shows the banner "Fictitious data — demo"; a short checklist runs before any media leaves the machine (no real notification, no real account, no real map address in view).

---

## 23. Security per build step (the security part of "done when")

APP-CONCEPT's quality rule: a step is done only when it is at full quality, the regression suite is green, compatibility is checked, **security is checked**, and its docs are updated. This table is the "security is checked" part. Every step's PR also passes the checklist of §23.1.

| Step (APP-CONCEPT §5) | Security controls the step must ship | Proof in the PR |
|---|---|---|
| **P1.1** Repo and CI | Branch protection; SHA-pinned Actions; `permissions: read`; `persist-credentials: false`; gitleaks (pre-commit + CI + history), Semgrep CE, osv-scanner, `pnpm audit`, zizmor, Dependabot with cooldown; pnpm `minimumReleaseAge` (09 §2.3); `SECURITY.md`; PR template (§23.1); `.env.example` | A green run; gitleaks history scan 0; zizmor 0 High |
| **P1.2** Sign-in (Keycloak mock, hooks, tests) | §5 in full: one provider, PKCE in the system browser, LargeSecureStore, both hooks, `identity_links`, config check, session rules, step-up helper | T-HOOK-* green; PT-AUTH-01/02/04 on local; the Entra-shaped fixture passes; **read line by line together** |
| **P1.3** Roles | `user_roles`, `private.has_role`, `admin_grant_role` / `admin_revoke_role` (step-up, audit), the bootstrap-admin script | Matrix rows; PT-BFLA-01 |
| **P1.4** Database rules and their tests | Schema v1 test-first; AZ-1..AZ-12; `rls-matrix.yaml` + generator; canary; coverage checks; Splinter; `data-inventory.yaml` + check; `audit_log` with hash chain | The canary's failing run and the green run both linked; Splinter 0 ERROR; **read line by line** |
| **P1.5** Realtime and push plumbing | Private channels, one policy per topic prefix, id-only payloads; outbox with generic texts; token register/unregister and dead-token pruning | PT-RT-01..03; lock-screen screenshot |
| **P1.6** Maps, OSRM, ETAs, traffic adapter | OSRM access log off; `safeFetch` allowlist; traffic-API key server-side; coordinates rounded, no member id sent | PT-LOG-01 (routing part); the `edge-fetch-safe` check |
| **P1.7** CI security scans + staging | Staging TLS and headers; Keycloak hardening; proxy log format; ZAP baseline and testssl wired (staging is the self-hosted stack, 01 AR-1, so no keep-warm job); *added Fri 13 Nov 2026 (B13a, review round 2):* pg_net's schema `net` closed to members: the deploy script, as `supabase_admin`, revokes USAGE on `net` and EXECUTE on every `net.*` function from PUBLIC, `anon` and `authenticated` (the image grants the last two explicitly, so a revoke from PUBLIC alone leaves them), and every privilege on `net.http_request_queue` and `net._http_response` from PUBLIC, after granting SELECT, INSERT, UPDATE and DELETE on both to the `pg_net.username` role (`postgres`), whose worker reaches them only through PUBLIC (round-2 cross-check) | testssl grade A; ZAP report; config check on staging; `has_schema_privilege` on `net` and `has_function_privilege` on `net.http_post` and `net.http_get` false for `anon` and `authenticated` on staging; `has_table_privilege` on both tables true for the `pg_net.username` role, false for `anon` and `authenticated`; a wake from `private.call_function` reaches its endpoint after the revoke |
| **P1.8** iOS simulator lane | Build credentials only in the protected Environment | Workflow review (zizmor) |
| **P2** Core features (each its own PR) | Publish/edit/cancel and repeating trips; both pin types with the hints; search with V-1..V-10 and the limits; requests and invites with §9.2; stops; map and « Naviguer » (disclosure); 1:1 chat with §9.3–§9.4; notifications; profile basics (name read-only, optional faculty, no member role shown: S0-19, S0-20; the earned Verified mark, stored once and sent as the boolean only, S0-35, S0-38); report and block and the moderation console with §13; location consent and the privacy centre with export, deletion and the retention jobs; cancellations and no-shows recorded with §12 (without money) | For each: matrix rows + limit tests + the relevant PT cases; the inventory updated |
| **P2 live** Live location, live ETAs and arrival (B38a, B38b, B38c; core since Thu 8 Oct 2026, S0-58; was X2) | §8 (L-1..L-10), with the consent as a condition of publishing; the code-path guard; the `live_location@v2` and `privacy@v2` texts and the DPIA note (§20.12); §12.3 evidence CHECK; the late-arrival marks and the driver's 24 h contest, without money (§12.4) | PT-LIVE-01..06; T-LIVE-SCHEMA; T-GEO-1; PT-ARR-01..03; T-ARR-*; **read line by line** (B38a, B38c); at G-C (B48): the live log-grep, the iOS simulator video, the Play foreground-service and precise-location declaration drafts |
| **P3** Core quality gate | ZAP, MobSF (APK), testssl, `security:all` v1 with every custom rule proven; the PT subset AUTH, SESS, BOLA, BOPLA, BFLA, RT, VIS, RATE, INJ, XSS, PRIV, MOB, LOG, DL, ERR, LIVE and ARR (LIVE and ARR added Thu 8 Oct 2026, S0-58), and PT-WAF-05 with a real live broadcast at B50a; dossier chapters 0–6 and 8–16 for the core; the known-issues register | 0 open High; Mediums fixed or accepted with a reason |
| **X1** Photo and car | `media-upload` with metadata stripping; private buckets; signed URLs; no plate until acceptance (X1-2); `vehicles.plate` column privilege | PT-STO-01..03; matrix row for the plate |
| **X2** Traffic provider (amended Thu 8 Oct 2026, S0-58: live location and late arrival moved to the core, row P2 live) | The traffic row of §20.6: server-side calls only at the moments a person starts, stop coordinates rounded to 3 decimals, never the live position, no member identifier, results never stored; the key server-side only; the budget guard; `traffic.provider = 'none'` by default; the DPO's approval of Mapbox (§20.6); the See live traffic button sends the campus point only and is behind `features.live_traffic` (§20.6, B64) | PT-LOG-01 (routing part); the `edge-fetch-safe` check; the fallback proven with the key removed |
| **X3** Fair pricing | §11 (PR-1..PR-8) | T-PRC-*; PT-PRICE-01..03 |
| **X4** Ratings and reliability counts | §13.5; counts via RPC only | T-RATE-*; matrix rows |
| **X5** Urgence | `tel:` links; trip details shared only through the OS share sheet by the member; numbers admin-configurable with a source and a "checked on" date [V, 09 §7]; no monitoring promise | UI test; wording review |
| **X6** Wallet | §10 in full, incl. the second approval and the kill switch | T-WAL-*, PT-WAL-01..06; the dossier wallet chapter; **read line by line** |
| **X7** Comforts | Instant booking uses the same accept guards and hold; saved-search alerts store a pin (inventory row, ≤ 5 per member, same hint, deleted with the account); group chat keeps every chat rule, members = accepted passengers + driver; per-type notification settings; place-name search over curated `places` only (no third-party geocoder receives member data); admin stats page shows aggregates only, suppressing any cell below 5 members [I]; offline trip card stored encrypted like the session and deleted after the trip | Matrix rows for new tables; T-INV-01 |
| **P5** Polish and deliverables | Full self-pentest (§25); self-host hardening (proxy limits, encrypted backups, a restore drill, image digests, Trivy); the complete dossier and reviewer kit; the SEC clip (`security/demo-attacks.sh` showing refusals on the local stack); `security:all` green on the release commit | Pentest report, retest log, dossier |

### 23.1 PR security checklist (in `.github/PULL_REQUEST_TEMPLATE.md`)

**Amended Fri 27 Nov 2026 (the student's decision; decisions log):** no new step record is written. Every pull request still meets the controls of its step's row above that it ships, and says so in one line of its description. A critical change also goes through this checklist, and its description says how each line that applies is met (`CLAUDE.md`, step 6).

- [ ] Tests written first; the failing run and the passing run are pasted.
- [ ] New table or column → RLS on, matrix rows, `data-inventory.yaml` row (purpose, basis, visibility, retention).
- [ ] New function → `security definer` template, `revoke … from public, anon`, `rpc-matrix.yaml` row, rate limit if user-triggered, idempotency key if repeatable.
- [ ] No direct client write added; no `user_metadata`, e-mail or domain in any authorization decision.
- [ ] No new permission, SDK or dependency without an ADR (licence, cost, trackers).
- [ ] No secret, real person, phone number, plate or coordinate of a real home in code, fixtures, screenshots or logs.
- [ ] Logs and notifications checked for personal data.
- [ ] `/security-review` run for auth, RLS, RPC, Storage, Realtime, Edge Function, wallet, pricing, live-location or console changes; security-critical PRs (sign-in, database rules, wallet) read line by line with the student.
- [ ] Dossier section and the §2 matrix evidence path updated.

**Amended Tue 10 Nov 2026 (S0-163):** the checklist is carried by the step record, `evidence/steps/<step id, lower case>/record.md`, made from `evidence/steps/TEMPLATE.md`, and no longer by the PR body. A step still has its own PR. `.github/PULL_REQUEST_TEMPLATE.md` is now short: the step, the path of the step record, `Closes #<issue>` and the labels' reasons. Nothing is pasted or ticked in the PR body. The record is committed on the step branch, so the proof stays in the repository after the squash merge. So where §2 (BR-09.1), §23 and this heading say a checklist or a proof is "in the PR", it is in the step record that the PR names. In the first item, the failing run and the passing run are pasted in the record, with the SHA of the red test commit and of the commit `pnpm verify` ran green on. The eighth item is the record's F4 and now reads: for a security-critical step (09 §3.4: its diff touches a `security-critical` path of `.github/labeler.yml`, or its card's header says security-critical, or its subject is in 09 §3.4's list), a second review round on the fixed diff, and `/security-review` with an independent Claude reviewer's cross-check of every finding (S0-162), recorded in the step record. A step that is not security-critical needs no `/security-review`; it gets a second review round only when the first round led to a fix in code that is not a test, a comment or a doc. The line-by-line reading with the student ended with S0-146 (09 §1).

---

## 24. Security & Privacy dossier (deliverable outline)

**Title:** *CoUSJ — Security & Privacy Dossier*, English (APP-CONCEPT §2), with a 1–2 page French « Synthèse » at the front (amended Wed 7 Oct 2026, ADD-DOC: previously only if USJ asked; 09 §9.4). Sources: this section, `rls-matrix.yaml`, `data-inventory.yaml`, the reports pack. Generated parts are marked ⚙.

| # | Chapter | Content |
|---|---|---|
| 0 | Summary | Scope, versions, status of every brief line (⚙ from §2), evidence index, how to re-run everything (`pnpm security:all`) |
| 1 | Scope and architecture | Components, trust boundaries (§3), environments, hosting and data location |
| 2 | Standards and levels | OWASP Top 10:2025, API Top 10 2023, ASVS 5.0 (L1 + L2 for V6/V7/V8/V10 + listed items), MASVS 2.1 MAS-L1; the justified exclusions |
| 3 | Threat model | STRIDE, abuse cases, residual-risk register (§4) |
| 4 | Authentication | Entra single-tenant, the claims contract, hooks, PKCE, tokens on the device, session rules, step-up, leavers, tenant-confusion controls |
| 5 | Authorization | Roles, AZ rules, visibility per table, ride context, open-visibility guard rails, blocks, sanctions, Realtime and Storage rules, ⚙ the permission matrix and the RLS matrix results |
| 6 | Personal data protection | Law 81 mapping, USJ's own policies and the DPO approvals (§20.14; added Wed 7 Oct 2026, ADD-SEC-DP), GDPR benchmark, ⚙ inventory, not-collected list, third parties, retention, consents, export, deletion, DPIA-lite summary |
| 7 | Communications, storage and secrets | TLS, headers, WAF compatibility and USJ's security mechanisms (§16.6, with the WAF lane's result; added Wed 7 Oct 2026, ADD-SEC), device storage, backups, the secrets inventory and rotation, pinning/root-detection rationale |
| 8 | Application security | Validation, encoding, injection (with the SQL-injection test results), SSRF, errors, deep links, rate limits |
| 9 | Mobile security | MASVS mapping, permissions, the location code-path guard, OTA policy, MobSF results |
| 10 | Live location and arrival (core since S0-58) | §8, §12.3; the DPIA note on mandatory live location (§20.12); the Play and App Store texts |
| 11 | Money (X6) | The MockWallet boundary, ledger integrity, concurrency, events, limits, fraud controls, the legal framing (licensed partner; USJ never holds funds) |
| 12 | Pricing integrity (X3) | §11 |
| 13 | Moderation and people safety | Reports, evidence snapshots, sanctions, disputes, ratings, harassment escalation to USJ's procedure, the Urgence screen |
| 14 | Supply chain and SDLC | Workflow, tools, gates, remediation times, SBOM |
| 15 | Logging, audit and incident response | Log inventory, `audit_log`, monitoring, RB-IR |
| 16 | Security testing and evidence | Test strategy, ⚙ results, the pentest report, the known-issues register |
| 17 | Compliance checklist | ⚙ ASVS and MASVS rows: pass / N/A / planned, with evidence links |

Annexes: A. Privacy notice · B. Charter · C. Pre-filled Law 81 Art. 96 declaration (14 items) · D. Hardened configuration export (Auth, PostgREST, Realtime, proxy) · E. DPIA-lite · F. Store-compliance texts · G. Runbooks index (RB-03 rotation, RB-IR incident, deletion requests, restore; since Wed 7 Oct 2026, the full set and the maintenance calendar of DG chapter 15, ADD-DOC-MAINT) · H. Glossary · I. WAF integration summary: one page for STI drawn from DG chapter 14 `docs/dg/waf-integration.md` (hostnames, methods, content types, limits, WebSocket, exclusions, exemptions, logs, TLS, health URL) and the lane's claim (added Wed 7 Oct 2026, ADD-SEC) · J. Security test plan: the scope, methods, environments, schedule, roles, entry and exit criteria, pass criteria and the rules of engagement for STI's testers (BR-12.1) of every security test (§7, §18, §25 with PT-EDGE-01 and PT-WS-01, the WAF lane of §16.6), v1 at B50a, final at B99 (added Wed 7 Oct 2026, ADD-SEC; e-mail 2, question 2's default).

---

## 25. Self-pentest plan

### 25.1 Scope
- **In scope:** our local stack; our staging (the self-hosted stack on the free staging host, 01 AR-2: Keycloak, OSRM, MockWallet, console); our app builds (APK; iOS simulator build).
- **Out of scope, never touched:** USJ systems (the Entra tenant, websites, e-mail); Microsoft, Google, Apple and Expo infrastructure; public OSM, OpenFreeMap and OSRM demo servers; the traffic-API provider; the IPT site; any real payment or wallet provider. Law 81 Art. 110 makes unauthorised access to an information system a crime [V, 05 §4.1].

### 25.2 Rules of engagement
- Only our own accounts and the fictitious personas; no social engineering; no testing of other people's systems.
- Load and burst tests (k6) run only against the self-hosted staging host, never against third parties; on the PC option they run from the PC's own network, never through the tunnel (01 §5.6.3).
- If real personal data ever appears, stop, record, and report it to the student.
- Evidence is sanitised (no tokens, keys or cookies) and stored in `evidence/pentest/<date>/`.
- The WAF lane (added Wed 7 Oct 2026, ADD-SEC): the PT-WAF cases run against the `waf-*` hostnames; every other case, ZAP and `demo-attacks.sh` run against the normal hostnames, which have no WAF, so they test the application itself. (Only the recorded SEC clip runs on the local stack, §25.7.)

### 25.3 Method
- Authorization testing with each persona's own token over raw HTTP (curl / a REST client), following the persona matrix; automated scans (ZAP, MobSF, testssl, Trivy, Semgrep, osv-scanner, gitleaks, Splinter); traffic inspection of the app on the Android emulator with a local intercepting proxy we control, to confirm what the server sends (e.g. that no unnamed stop carries an identity, that no response carries an identifier); MASTG tests for the MAS-L1 controls.

### 25.4 Test catalogue
| ID | Area | Objective | Expected result |
|---|---|---|---|
| PT-AUTH-01..04 | Sign-in | Other sign-in paths; ineligible identities; code interception without the verifier | All refused (§5.12) |
| PT-SESS-01..05 | Sessions | Refresh reuse after logout; expired token; 30-day re-SSO; stale step-up | Refused / re-authentication required |
| PT-AUTHZ-01 | Anonymous | Every REST, RPC, Realtime and Storage path without a session | 401 or empty |
| PT-BOLA-01..08 | Objects | Each persona reads or changes trips, stops, pins, requests, bookings, conversations, messages, reports, disputes, wallet rows of others | Matches `rls-matrix.yaml` 100 % |
| PT-BOPLA-01..05 | Properties | Direct writes to status, seats, price, driver, campus, the member role (`badge`), the Verified timestamp (`verified_at`, S0-38), amounts; `select=*` on profiles and vehicles | Refused; minimal columns; no identifier, phone or member role in any member-facing response; the Verified mark only as the boolean `verified` (no `verified_at`, `verified_on` or other date of the mark, S0-35, S0-38) |
| PT-BFLA-01..03 | Functions | Self-granting a role; moderator and admin RPCs as a member; ban as a moderator | Refused (`forbidden`) |
| PT-VIS-01..07 | Open visibility | Direct table reads of trips/stops/pins as a non-participant; stop names before acceptance; search caps; blocked members in results; past trips; suspended members' trips; the `snapped` switch; a search for one campus returning another campus's trips; a closed campus still searchable | Only V-1..V-10 behaviour |
| PT-RT-01..03 | Realtime | Join another member's `user:`, `trip:` and `conversation:` topics; stay subscribed after a block or cancellation | Refused / cut |
| PT-LIVE-01..06 | Live location (core, B38a) | §8.3 | As listed |
| PT-STO-01..03 | Storage (X1) | §6.9 | Refused; no metadata in stored photos |
| PT-RATE-01..06 | Limits | §14.3 (PT-RATE-05 and -06 added Wed 7 Oct 2026, ADD-SEC) | 429 at the caps; flag raised; a spoofed forwarding header changes nothing; separate buckets per client behind a trusted source |
| PT-BIZ-01..06 | Business logic | 20 parallel accepts on a 1-seat trip; requesting a seat on one's own trip; requesting a past trip or within 15 min of departure (03 DL-11); message flood; a new invite inside the 7-day decline cool-down; an invite to a member whose pin does not match | Exactly one accept succeeds; the rest refused with the documented codes |
| PT-INJ-01..04 | Injection | SQL metacharacters and filter syntax in every search and text parameter; RPC arguments; log lines | No effect; generic errors |
| PT-XSS-01..03 | XSS | Script and markup in names (via the IdP fixture), notes, messages and reports, rendered in the app and the console; `javascript:` links | Rendered as inert text; links refused |
| PT-EF-01 | Edge Functions | No token, a forged token, a user id in the body | 401 / the body's user id ignored |
| PT-WAL-01..06 | Wallet (X6) | §10.10 | As listed |
| PT-PRICE-01..03 | Pricing (X3) | §11 | As listed |
| PT-ARR-01..03 | Arrival (core, B38c) | An arrival event carrying coordinates or unknown keys; an « Arrivé » before departure; a replayed device event | CHECK violation; refused; processed once |
| PT-PEN-01..03 | Penalties | « Absent » before it opens; a second contest; a contest after the window | Refused (`too_early`, `invalid_state`, `too_late`; *amended Wed 23 Dec 2026:* `duplicate` is no error code, 03 §4.7 gives `invalid_state`) |
| PT-MOD-01..04 | Moderation | A moderator reading live messages or positions; a ban without admin; an unaudited sensitive read; editing `audit_log` | Refused / audited |
| PT-PRIV-01..05 | Privacy | Export completeness; deletion completeness (DB, Storage, push tokens); a retention run; consent withdrawal; lock-screen text | Complete; clean; generic |
| PT-PHONE-01 | Phone | Any phone-number pattern in any API response of the golden path | 0 |
| PT-LOG-01 | Logs | §19.2 grep, the WAF log included when the WAF lane runs (amended Wed 7 Oct 2026, ADD-SEC-DP) | 0 hits |
| PT-DL-01 | Deep links | Malformed and foreign ids through `adb shell am start` | Home screen; no state change |
| PT-ERR-01 | Errors | Malformed payloads everywhere | Generic errors with a request id |
| PT-MOB-01..06 | Mobile | MobSF static (APK; iOS if supported); secrets in the bundle (`sb_secret_`, JWT patterns); cleartext; exported components; `adb logcat` free of tokens and personal data; backup flags | No unexplained High |
| PT-NET-01..02 | TLS | testssl; interception with a user-installed CA on the emulator | Grade A; the app refuses the connection |
| PT-WAF-01 (added Wed 7 Oct 2026, ADD-SEC; §16.6) | WAF true positives | The PT-INJ and PT-XSS payloads through `waf-api` and `waf-console`, then the same payloads to the normal hostnames | Blocked at the test WAF with the JSON 403 and a support ID; still refused by the application without the WAF |
| PT-WAF-02 | WAF compatibility | The core Android suite, the console Playwright run, the integration HTTP-surface suite, the `/healthz` probe and a k6 smoke through the `waf-*` hostnames, in blocking mode | All green; the exclusion list is the only change, each entry scoped and justified |
| PT-WAF-03 | Client IP through the WAF | PT-RATE-06 through the test WAF; a spoofed `X-Forwarded-For` sent through it | Separate buckets per client; the audit address is the client's, never the WAF's; the spoofed value is ignored |
| PT-WAF-04 | Limits and formats | A JSON body above 64 KB; a 2 MB photo as `multipart/form-data` with a filename; the same photo as a raw `image/jpeg` body; a `PUT`, `PATCH` or `DELETE`; a tiles `Range` request; an error envelope to `waf-errors` | 413 for the oversized body; the multipart photo passes; the raw body and the other methods are refused; the Range request gets 206; the envelope is accepted |
| PT-WAF-05 | WebSocket through the WAF | Join a private topic, hold 10 minutes idle (heartbeats only), send a live-location broadcast (core since S0-58, so from B50a), force a drop and reconnect | No disconnect while idle; the broadcast arrives; the reconnect rejoins; the frame types and the largest frame size recorded for the sheet |
| PT-WAF-06 | Block handling | A forced block in the app and the console: an F5-style HTML page with 200 OK, and the test WAF's JSON 403 | `edge_blocked` shown with the support ID; no crash; the GlitchTip event holds no body |
| PT-EDGE-01 (added Wed 7 Oct 2026, ADD-SEC) | Slow request | A request body sent at 1 byte a second to `api.*`, and request headers held open | Caddy closes both within its server `timeouts` (`read_header`, `read_body`; Caddy's `read_body` has no limit by default, so the Caddyfile sets one [V, https://caddyserver.com/docs/caddyfile/options]; values set in B16 [I]); no worker starvation; other requests unaffected |
| PT-WS-01 (added Wed 7 Oct 2026, ADD-SEC) | WebSocket abuse | A frame larger than the largest measured frame (01 §7.4), and an upgrade with a foreign `Origin` | The oversized frame is refused or closes the socket, and Realtime keeps serving the other sockets (no crash); the foreign-`Origin` result is recorded for the integration sheet |
| PT-SC-01..03 | Supply chain | Dependency audit; history secret scan; SBOM | 0 High open without an exception |
| PT-CONF-01..04 | Configuration | Config check; Splinter; exposed schemas; redirect allowlist | Clean |

### 25.5 Severity and triage
- Severity: CVSS v4.0 base score, mapped to Critical/High/Medium/Low, with the fix times of §18.4.
- Each finding goes into `docs/sd/known-issues.md`: id, title, severity, affected component, evidence path, fix PR or accepted-risk reason, owner, date.

### 25.6 Retest and closure
Every fix gets a regression test (pgTAP, unit or Maestro) and a retest of the original case; a finding is closed only with the retest evidence. The final `security:all` runs on the release commit, and its report pack is attached to the submission.

### 25.7 Reviewer kit
- `pnpm security:all`: Semgrep, gitleaks, osv-scanner, pnpm audit, zizmor, Splinter, the pgTAP suite with the RLS matrix, the config check, the inventory check, and (with staging credentials) ZAP baseline and testssl; outputs to `security/reports/<date>/` with a `README.md` giving the command, the commit SHA and the date.
- `security/demo-attacks.sh` (the SEC clip): runs a set of refused attempts against our own stack and prints each refusal. The gate runs stay on staging (§25.2); the **recorded clip** runs on the local stack (amended Thu 24 Dec 2026, decisions log). The attempts: anonymous read, cross-member read, direct status write, self-granted role, forged and replayed wallet events, a double-spend race, a foreign live topic, an arrival event with a coordinate, a client-sent price.
  As built (B50, Thu 24 Dec 2026): the script runs on the local stack only and writes `demo-attacks.txt` beside the `security:all` pack; the two wallet attempts are listed as not built until X6 exists, and a gate run against staging is not built (it needs staging keys and accounts).

---

## 26. Sources

Read in this pass (2026-09-27):
- [V] Supabase, Before User Created hook: https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook
- [V] Supabase, Custom Access Token hook: https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook
- [V] Supabase, User sessions (JWT 1 h default, refresh reuse 10 s, time-box and inactivity on Pro and up): https://supabase.com/docs/guides/auth/sessions
- [V] Supabase, Expo React Native tutorial (LargeSecureStore, `detectSessionInUrl: false`): https://supabase.com/docs/guides/getting-started/tutorials/with-expo-react-native
- [V] Supabase, Identity linking (automatic linking by e-mail; manual linking off by default): https://supabase.com/docs/guides/auth/auth-identity-linking
- [V] Supabase, Advanced pgTAP testing (basejump test helpers): https://supabase.com/docs/guides/local-development/testing/pgtap-extended
- [V] Supabase Splinter (advisor lints as SQL): https://github.com/supabase/splinter
- [V] PostgREST, errors (`PTxyz` and `PGRST` custom statuses): https://docs.postgrest.org/en/stable/references/errors.html
- [V] OWASP ASVS 5.0 chapter files V2, V4, V6, V7, V8, V10, V13, V14, V15, V16: https://github.com/OWASP/ASVS/tree/master/5.0/en
- [V] OWASP MASVS releases (v2.1.0 latest, 18 Jan 2024): https://github.com/OWASP/masvs/releases
- [V] Trivy supply-chain compromise, CVE-2026-33634 / GHSA-69fq-xp46-6x23 (safe: trivy ≤ 0.69.3, trivy-action 0.35.0, setup-trivy 0.2.6): https://github.com/advisories/GHSA-69fq-xp46-6x23
- [V] osv-scanner (V2, Apache-2.0, `scan source -r`): https://github.com/google/osv-scanner
- [V] zizmor (MIT): https://github.com/zizmorcore/zizmor
- [V] Google Play, User Generated Content policy: https://support.google.com/googleplay/android-developer/answer/9876937

Carried from the research tracks (URLs in those files; tags as recorded there): `research/05-security-privacy.md` §11 (OWASP Top 10:2025, API Top 10 2023, MASVS, Law 81/2018 SMEX translation, Entra optional claims, Supabase Azure provider, Realtime authorization, API keys, rate limits, Apple and Google store rules, CodeQL licence, Semgrep and gitleaks licensing, Dependabot cooldown, npm `min-release-age`, MobSF), `research/07-synthesis.md` (USJ tenant facts, the ID-token path caveat, Entra client-secret lifetimes, the Supabase image's extensions), `research/03-stack-architecture.md` §4 (RFC 8252 flow, Azure claim parsing), `research/09-live-location-safety.md` (permissions, transport, stop rules, disclosures), `research/10-wallet.md` (BD 13790 limits, ledger, MockWallet), `research/11-pricing-data.md` (fuel pipeline, anti-gaming), `research/12-arrival-detection.md` (signals, evidence CHECK, logs), `PLAN.md` v4 (gates, execution traps F1–F34, repo layout, DoD).

---

## Open questions

| # | Question (for) | Recommended default until answered |
|---|---|---|
| OQ-S1 | Will STI register the production app in the USJ tenant (single-tenant, Web redirect to the Auth callback, scopes `openid profile email`, optional claims `acct`, `email`, `xms_edov`, `given_name` and `family_name`; the full request is 01 §8.4.1, amended Wed 7 Oct 2026, ADD-AUTH), and is a **client secret** (6–12 months, rotation runbook) acceptable, given Microsoft prefers certificates? (STI) | Keycloak mock and our Entra test directory for the demo; the DG's registration guide; client secret with a 6-month lifetime and RB-03 |
| OQ-S2 | Who is the **data controller**, and which Law 81 route applies: prior consent (Art. 94(7)) or a declaration (Art. 95–96)? (USJ legal) | USJ as controller; consent route with versioned consents; Annex C ready if counsel prefers to declare |
| OQ-S3 | Which members are in scope: tenant members only, or also guests, alumni, `hdf.usj.edu.lb`? Does every PSG member and part-time teacher have an account? (STI) | Tenant members only (`acct=0`), `usj.edu.lb` + `net.usj.edu.lb`; guests, alumni and HDF off (configurable) |
| OQ-S4 | Is the **open route and stop visibility** before acceptance acceptable to USJ's safety and legal view, or should it be snapped to public places? (USJ) | APP-CONCEPT's `exact` with the guard rails of §6.5; the `snapped` switch ready for STI |
| OQ-S5 | Who moderates, what is the **harassment escalation path**, and how long must reports and evidence be kept (Law 205/2020, Law 81 Art. 97)? (USJ) | USJ-designated moderators, a 48 h first-response target, escalation to USJ's existing procedure, report evidence kept 12 months after closure |
| OQ-S6 | How long must **wallet ledger records** be kept, and in which form, once a licensed partner is involved? (USJ legal / the partner) | Kept pseudonymised until USJ decides; the demo ledger is fictitious and resettable |
| OQ-S7 | Where will production run (USJ on-premises, USJ cloud, a provider abroad), and are the processors acceptable: Expo Push, FCM/APNs, the traffic-API provider? (STI) | USJ self-host; Expo Push with the documented switch to direct FCM/APNs; the traffic API off in production until STI approves (the OSRM estimate stays) |
| OQ-S8 | Does STI have a **security validation standard or template**, and does it want logs sent to a SIEM? (STI) | Our OWASP/ASVS/MASVS mapping and dossier structure; local logs with the retention of §19.1 |
| OQ-S9 | Is keeping a **keyed hash of a banned member's `tid:oid`** after they delete their account acceptable, to stop ban evasion? (USJ legal) | Keep it only while the ban is active, disclosed in the notice |
| OQ-S10 | Does USJ accept an **18+ attestation** (no date of birth) as the age control? (USJ) | Yes: attestation at first run, report category for suspected minors |
| OQ-S11 | Which USJ address should the in-app « Contact & safety » page and `SECURITY.md` give after handover? (USJ) | The public setting `support.contact_email` (06 OQ-C5): the fictitious `support@demo.usj.test` in the demo; STI's address at handover |
| OQ-S12 | Is the member role (02 `profiles.badge`: student / teacher / PSG, from the USJ sign-in) stored at all now that no screen shows it (S0-19)? (the student / USJ) | Kept, for console statistics only: never in a member-facing response; the column is not granted to `authenticated` (02 §6.1.1 already removed it from the `profiles` grant), staff read it only as counts through `admin_stats()` (02 §6.1.1; never on one member's console page, 06 AC-20, OQ-C7), and no token claim carries it (C7). If USJ prefers not to keep it, the column, `badge_source` and `auth.badge_groups` go, and only the console's role aggregates are lost (P-4). **Settled Fri 2 Oct 2026 (S0-37):** the student keeps the role, stored for console totals only (Stats aggregates through `admin_stats()`), never per member and never to members; the default above stands (06 OQ-C7, index OQ-ST-16) |
| OQ-S13 | When neither the IdP nor the e-mail domain gives a role, is the member still asked to self-declare one (the old M05b choice)? (the student) | No: nothing shows the role, so asking would collect data with no member-facing purpose (P-4); the role stays null and counts as "unknown" in console statistics; it is not an onboarding condition (§5.10; 02 §6.1.2 already dropped faculty and badge from onboarded_at) |
| OQ-S14 | With X4's reliability counts on ride cards, a member who sees another member's "Verified" mark go while their no-show count stays the same can guess that a moderator acted, although S0-35 intends a lost mark never to reveal a sanction. Is that residual inference acceptable? (the student) | Yes, accepted as RR-9: it needs repeated ride contexts with that person, it stays a guess (the count covers 12 months and the mark also depends on later trips), and it never says which action or why. The alternative is that only `confirmed` no-shows remove the mark (a change to 03 DL-19), which removes the inference but lets a warned, suspended or banned member keep it. 07 OQ-UI-17 raises the same inference (index OQ-ST-21). **Withdrawn Fri 2 Oct 2026 (S0-38):** the mark is a milestone that nothing removes, so it never goes and no sanction can be inferred from it; RR-9 is retired, and 07 OQ-UI-17 and index OQ-ST-21 fall away the same way |
| OQ-S15 | The mark reads only what retention keeps: trips and bookings are pseudonymised at 12 months (§20.7), so a member's last completed trip stops counting 12 months after it and the mark lapses until their next completed trip; a purged no-show or sanction never brings it back, because the trip before it is pseudonymised first [I]. Is that acceptable, or must "Verified" outlive the 12 months? (the student; 03 owns the rule) | Accept the lapse: "Verified" then means a completed trip in the last 12 months with nothing bad since, and nothing extra is stored to keep it (P-4). The alternative, a stored date of each member's last qualifying trip, is what S0-35 ("never stored as a flag") rules out. 03 DL-19 (h) and 02 §5.5 (Retention) already build this default (index OQ-ST-22). **Withdrawn Fri 2 Oct 2026 (S0-38):** the student chose the stored date: the mark is set once (02's `profiles.verified_at`) by the first qualifying completion, never cleared and kept until account deletion (§20.4), so it outlives the 12-month pseudonymisation and never lapses; index OQ-ST-22 falls away and 03 DL-19 changes with it |

---

## New names proposed

The data-model section owns table and column names; the domain-logic section owns RPC names. Names already introduced by `03-domain-logic.md` (`svc` schema, `idempotency_keys`, `disputes`, `series_bookings`, `open_contest`, `get_deletion_blockers`, `admin_update_settings`, `private.assert_active_member`, `private.has_role`, `private.is_blocked_between`, `private.is_trip_participant`, `private.emit`, `private.audit`, `private.broadcast`) are reused, not re-proposed.

**Campus update (Fri 2 Oct 2026):** no new table, column or function; it adds the rule ids CF-1..CF-5 (§11.1) and the abuse case AC-29 (§4.2), drops the JWT claim `app_badge` (§5.5 C7), and reuses 02's `campus_id`, `trip_direction` (`to_campus` / `from_campus`) and `profiles.badge` / `faculty_code` names.

**Identity rules (Fri 2 Oct 2026, S0-34..S0-37):** no new table, column or function; members receive the derived boolean `verified` (the field name of S0-35), and staff the extra `verified_detail` of `admin_get_user` (06 New names); the read-time rule is 03 DL-19 and its helpers are 02 §5.5's `private.is_verified` and `private.verified_state` (cross-check, same day). Adds the residual risk RR-9 (§4.3) and the open questions OQ-S14 and OQ-S15.

**Verified as a milestone (Fri 2 Oct 2026, S0-38):** one column instead of the read-time helpers: 02's `profiles.verified_at` (`timestamptz null`, set once by the first qualifying completion and never cleared; 02 owns the final name and table) replaces `private.verified_state` and its removal logic; members keep the boolean `verified`, and staff get the date as 06's `verified_on`, which replaces `verified_detail`. RR-9 is retired and OQ-S14 and OQ-S15 are withdrawn.

**Live location in the core (Thu 8 Oct 2026, S0-58):** no new table, column or function here: 02's `live_sessions` moves to the core migration group Core-DB-5, and 03's `features.live_location` stays as the core kill switch. New here: the text versions `live_location@v2` and `privacy@v2` (§20.8), the DPIA note on mandatory live location (§20.12) and the §23 row "P2 live".

**Tables**
| Name | Schema | Purpose |
|---|---|---|
| `identity_links` | private | `user_id` (pk), `provider`, `tid`, `oid` (unique with `tid`), `first_seen_at`, `last_sso_at` |
| `session_sso` | private | `session_id` (pk, = `auth.sessions.id`), `user_id`, `sso_at`: the time of the real SSO that created the session, for step-up (§5.9) |
| (`reports.evidence` withdrawn: 02 stores the snapshot in `reports.evidence` and the hold in `conversations.legal_hold`) | — | — |
| `rate_limit_counters` | private | `action`, `subject`, `window_start`, `hits` (pk on the first three) |
| (`wallet_provider_events` withdrawn: 02's `wallet.wallet_provider_events` is the webhook inbox) | — | — |
| `wallet_adjustments` | wallet | pending admin adjustments above the second-approval threshold: `id`, `journal_spec`, `reason`, `requested_by`, `approved_by` (≠ requester), `status`, times |

**Columns**
| Table | Column | Purpose |
|---|---|---|
| `profiles` / `profile_private` (02) | `profile_private.account_status` (`active`, `suspended`, `banned`, `deleting`), `profiles.badge`, `badge_source`, `is_demo` | §6.1, §5.2, W-3 |
| `profile_private` | `accept_invites boolean default true` | §9.1 |
| `profiles` (02) | `verified_at timestamptz null`: the Verified milestone, set once, never cleared, not granted to `authenticated` (S0-38; 02 owns the final name) | §6.1, §20.4 |
| `banned_subjects` (02) | `subject_hash` | §13.3 |
| `attestations` | `kind` (`age_18_plus`, `driver_licence_insurance`), `text_version`, `attested_at`, `withdrawn_at` | §5.10 |
| `wallet_ledger` | `prev_hash`, `row_hash` | §10.3 |
| `audit_log` | `actor_kind`, `request_id`, `prev_hash`, `row_hash` | §13.4 |
| `live_sessions` | `end_reason` values `campus_reached`, `last_dropoff`, `roster_changed` (with the rest of §8.2) | §8.2 |

**Functions and Edge Functions**
`private.hook_before_user_created`, `private.hook_custom_access_token`, `private.subject_hash`, `private.in_ride_context`, `private.assert_recent_sso`, `private.rl_hit`, `private.end_user_sessions`, `public.search_trips`, `public.search_passenger_requests`, `public.get_trip` (02), `public.get_trip_vehicle`, the Edge Function `get-media-url` (02), `public.get_my_account_state` (02; it replaces the proposed onboarding-state and privileges reads), `public.block_user`, `public.unblock_user`, `public.create_report` (03; 08 first wrote `file_report`), `public.admin_grant_role` / `admin_revoke_role` (06), `public.admin_get_report` (06), `public.admin_list_audit` (06), `public.record_consent`, `public.withdraw_consent`, `public.register_push_token`, `public.unregister_push_token`, `public.start_live_session`, `public.stop_live_session`, `public.wallet_get_my_summary`, `public.wallet_get_my_history`, `public.wallet_request_topup`, `public.wallet_request_withdrawal`, `public.wallet_admin_adjust`, `public.get_my_rating_summary`; the retention jobs of §20.7; Edge Functions `media-upload`, `export-my-data`, `delete-my-account`, `wallet-webhook`; the package `packages/net` (`safeFetch`).

**Settings keys (`app_settings`)**
the GUCs `app.auth_allowed_providers` (new), `app.auth_allowed_tids`, `app.auth_allowed_email_domains` (02/01; not `app_settings` keys, so no console user can change which tenant is trusted), the settings `auth.badge_groups`, `auth.max_session_age`, `app.min_version`, `visibility.stops_before_acceptance`, `visibility.departure_pin_before_acceptance`, `moderation.denylist`, `pin.max_created_per_day`, `invite.max_created_per_day`, `request.decline_cooldown_days`, `limits.search_per_10min`, `limits.search_per_day`, `limits.search_flag_per_day`, `limits.pin_search_per_10min`, `limits.pin_search_per_day`, `limits.trip_edits_per_day`, `limits.messages_per_day`, `limits.blocks_per_day`, `limits.contests_per_week`, `limits.uploads_per_day`, `limits.topups_per_day`, `limits.withdrawals_per_day`, `limits.live_starts_per_trip`, `limits.push_tokens_per_day`, `wallet.provider`, `wallet.adjust_second_approval_minor`.

**Repo files**
`security/config-check.ts`, `security/rls-matrix.yaml`, `security/rpc-matrix.yaml`, `security/rls-gen.ts`, `security/matrix-coverage.ts`, `security/inventory-check.ts`, `security/splinter-allow.yaml`, `security/exceptions.yaml`, `security/gitleaks.toml`, `security/semgrep/`, `security/demo-attacks.sh`, `docs/data-inventory.yaml`, `docs/sd/known-issues.md`, runbooks `RB-03` (rotation) and `RB-IR` (incident).

**Test ID families**
`T-HOOK-BUC-*`, `T-HOOK-CAT-*`, `T-AUTH-UNIT-*`, `T-CONF-*`, `T-SEC-*` (from 03), `T-RLS-*`, `T-RPC-MATRIX`, `T-BLK-*`, `T-REQ-*` (requests and invites), `T-CHAT-*`, `T-MOD-*`, `T-AUD-*`, `T-LIVE-*`, `T-ARR-*`, `T-PEN-*`, `T-WAL-*`, `T-PRC-*`, `T-RATE-*`, `T-RET-*`, `T-DEL-*`, `T-CONS-*`, `T-ATT-*`, `T-INV-*` (data inventory), `T-SEED-*`, `T-NOTIF-*`, `T-CI-*` (build and manifest guards), `T-DEP-*` (dependency denylist); pentest cases `PT-*` (§25.4).

**Addendum of Wed 7 Oct 2026 (ADD-AUTH, ADD-TECH, ADD-SEC):** traceability rows ADD-AUTH, ADD-TECH, ADD-SEC, ADD-SEC-IP, ADD-SEC-WAF, ADD-SEC-DP, ADD-DOC (§2.1) and the tag ADD-SEC-RECON; tests `T-AUTH-UNIT-02` (§5.7), `T-HOOK-BUC-10` and `T-HOOK-BUC-11` (§5.5); pentest cases PT-RATE-05, PT-RATE-06 and PT-WAF-01..06 (§25.4); runbook stub `RB-AUTH-RELINK` (§5.6); sections §16.6 and §20.14; dossier Annexes I (WAF integration summary) and J (security test plan); repo files `security/licence-exceptions.yaml`, `infra/waf/coraza.conf`, `infra/waf/cousj-exclusions.conf`, `docs/dg/waf-integration.md`, `evidence/waf/<date>/`. 01 owns the edge names (`TRUSTED_PROXY_CIDRS`, the `waf` profile, the `waf-*` labels, `/healthz`, S-EDGE-1); 05 owns `edge_blocked`.
