# QuizHub Live — isolated local prototype

## Run

From `D:\jdq` (Node 20+; no install or environment credentials needed):

```powershell
node qhl_prototype/qhl_server.mjs
```

Player: http://127.0.0.1:4317/qhl_demo
Presenter: open the exact `http://127.0.0.1:4317/qhl_presenter#<credential>` URL printed by that command. The generated credential is private to the local process. It is removed from the address bar after loading and kept in that tab's session storage.

Optional configuration, before starting (PowerShell):

```powershell
$env:QHL_CUTOFF = '3' # last question with ranked joining allowed; 0–10
$env:QHL_PORT = '4317'
node qhl_prototype/qhl_server.mjs
```

Restart the runner for a fresh quiz. All quiz state is in server memory; restart loses it. Do not run this against production or expose the port publicly. It binds only to 127.0.0.1 and uses no external resources, libraries, credentials or network services. It does not read `.env`.

## Play a round

1. Open the presenter URL. In separate browser profiles/sessions open the player URL: solo, team captain, teammate. For convenient app-session isolation in separate tabs of one browser, these URLs use distinct credential storage slots:
   - Solo: http://127.0.0.1:4317/qhl_demo?session=solo
   - Captain: http://127.0.0.1:4317/qhl_demo?session=captain
   - Teammate: http://127.0.0.1:4317/qhl_demo?session=teammate
   - Late player: http://127.0.0.1:4317/qhl_demo?session=late
   These are separate application sessions, not browser security contexts. Use distinct browser profiles for actual browser-session isolation. A remote teammate is simulated locally; no LAN or internet access is enabled.
2. Join solo in the first. Create a team in the second. Copy its private invite into the teammate's invite field (or use the private link in a different browser profile). The captain chooses official answers; teammates can suggest. All members see the same official sheet and reviewer sheet.
3. Presenter **Next slide** opens round 1. Players automatically leave the lobby, and get ten editable numbered lines. Answers save while typing, serially per line, with server version checks and Saved status. Skipping is allowed. Refresh restores the browser's entry; a private reconnect credential in the player page can restore it in a different session. Browser storage holds credentials and the optional unranked self-score only; it is never the shared answer source.
4. To demonstrate marking, enter `Shakespear` on Q2 (accepted variant), and `Leonardo` on Q7 (initially disputed) on both sheets. Teammate suggests `Paris` for Q1; captain clicks **Use answer**.
5. Advance through Q3: joining still works. One Next to Q4 permanently closes ranked joining and team membership. Existing credentials reconnect. On the late session, ranked entry fails; select unranked and join. Its ten lines remain editable indefinitely, with no live question prompts, reveal answers, scoreboard or peer swap. Self-mark against your time-shifted video with its optional personal score box.
6. Advance through Q10. One **Next slide** reaches the answer-section opener. This single server transaction freezes all ranked sheets, pre-marks them, closes writing, and generates anonymous reviewer assignments. Players receive them by automatic polling (750 ms nominal interval; no refresh, submit or request-sheet button). Talk for your normal ~30 seconds before Next; that time is delivery time, with writing already locked. With zero or one eligible entry no peer assignment is made; a sole entrant sees the pre-marked result.
7. Confirm or flag a specific line on the anonymous peer sheet. Neither changes the score. Presenter sees question/reason flags. Use the presenter ruling form to accept `Leonardo` on Q7: every frozen sheet with that response gains the mark consistently, including pre-marks displayed to reviewers. Next answer-reveal cues expose only their corresponding official answers. The shared provisional scoreboard has all/solo/team filters; entries use anonymous labels.
8. Try Previous, replay the opener, or Preview it from the selector. There is still exactly one lock transaction and assignments remain stable. A forward jump processes crossed roles so it cannot bypass the cutoff or lock. Preview never changes state or reveals answers.

The private invite and reconnect credential grant access to an entry. Keep them private. This demo uses bearer capabilities instead of production Supabase identities. Presenter flags are free text and do not grant access to owner identities or keys. Marks are provisional; rulings can add accepted variants but the demo does not offer points editing or revocation of variants.

## Test and verification

```powershell
node --test qhl_prototype/qhl_tests.mjs
node --check qhl_prototype/qhl_client.js
node --check qhl_prototype/qhl_server.mjs
```

Passed four automated suites using independent capability-authenticated participant sessions and an actual loopback HTTP server:

- Solo + captain + remote teammate, shared suggestions, captain-only official saves, restored credential state, draft versions, Q3/Q4 entry and roster boundary, late unranked edits, spelling variant and consistent dispute ruling.
- Atomic lock/mark/swap, no self assignment, one-entry fallback, configurable cutoff, stale writes, duplicate Next compare-and-set, preview/replayed/backward events leaving locks and assignments unchanged.
- Client autosave queue serializes rapid edits, preserves the latest pending value and recovers from a lock rejection (tested with a minimal DOM status stub, not a browser).
- Concurrent HTTP save versus lock (frozen value matches whether the save was accepted), rejected post-lock writes, participant rejection from presenter controls/rulings, invalid session denial, no arbitrary sheet/key endpoint, private fixture not served, cross-origin mutation rejection, no identity/credentials in anonymous payload, unrevealed answer exclusion and flag payload unable to alter scores.

**Not verified:** full browser interaction across actual separate profiles and phone-width screenshot/layout. The browser automation host was unavailable. Native Firefox automation then stopped with: “browser URL policy enforcement is not yet supported for the current Windows browser.” No further UI actions were attempted. Responsive CSS and a viewport meta tag are implemented, but those do not replace visual verification. Real network delivery latency and physical remote devices are also unverified. SQL was neither executed nor connected to Supabase. Existing Next.js build/tests were not run because the standalone runner does not import or change that application and its build would write existing generated files.

See `qhl_verification.json` for the original-file hash comparison and Git status. Baseline working tree was clean. No pre-existing source, configuration, generated output, lockfile, migration or user work was changed. Git's ownership check required a command-scoped `-c safe.directory=D:/jdq`; no Git config was written. No repo instructions were found at the checkout root, parent or in `.agents`.

## Existing project inspected, read-only

This is package `jdq`, Next.js 15.1.11 / React 19, with remote `jayflynndev/jdq.git`. The existing Next root layout includes `SiteChrome`, auth/client integrations and optional third-party scripts. A separate runner avoids changing that infrastructure and ensures a local-only page.

- `src/host-slides/docxTextExtractor.ts`: Mammoth converts Word HTML and reconstructs ordered-list text.
- `src/host-slides/jayQuizTextParser.ts` / `types.ts`: parser produces HostDeck rounds/questions with IDs, prompts and answers. Existing HostQuestion has no accepted-variants field.
- `src/host-slides/slides.ts`: `buildHostSlideSequence` delegates to show-order logic. `components/host-slides/Presenter.tsx` renders that sequence and polls presenter-control state. `src/host-slides/presenterControl.ts` resolves actions using slide IDs/types. These are untouched.
- `src/host-slides/quizRecapAdapter.ts`: reviewed weekly decks produce question-only recap parts, deliberately omitting answers. `app/quiz-recap/[id]/page.tsx` reads recap data through Supabase.
- `components/auth/AuthenticatedRouteGuard.tsx`: Supabase user check redirects to `/auth?tab=signin`. The existing Live engine authenticates separately; the prototype does not alter either path.

## Smallest later integration

1. Add a reviewed server-side adapter from HostDeck + `buildHostSlideSequence` to `qhl_fixture.mjs`'s contract: quiz/round/question IDs, stable slide IDs, semantic roles, prompts, answer key and separately reviewed accepted variants. Never send the answer key through a player/recap serializer. Preserve the question-only recap adapter.
2. Send trusted committed live slide events from the existing presenter control server, carrying IDs/roles and an ordered revision; ignore preview and stale commands. This runner demonstrates monotonic high-water semantics. For multiple presenters/quiz processes, persist the revision and use row locks/transactions.
3. Replace in-memory QhlStore persistence with transaction-backed storage. Freeze, mark and assign in one transaction under the round row lock; publish notifications after commit. Keep player responses anonymous and assignment ownership server-side. Add production retry/recovery and durable exactly-once lock processing.
4. Replace local bearer credentials with verified Supabase users/membership and admin authorization. Hash private invite/reconnect tokens if retained. Keep service-role access server-only. Never expose raw private tables to player clients.
5. Add the isolated UI to a prefixed Next route only once shared layout/auth/network behavior is intentionally integrated. No navigation changes were made here.

## SQL review file

`qhl_supabase_review.sql` is outside auto-applied migration directories. It creates only a new `qhl_proto` schema and seven namespaced tables: rounds (private fixture/key), entries, members, sheets, anonymous assignment mappings, reviews and consistent rulings. All tables have RLS enabled, no client policies, and revoked anon/authenticated/PUBLIC access. Only the trusted service role is granted table access. It assumes a disposable Supabase test database, existing `auth.users`, roles and `gen_random_uuid()`.

This is a storage foundation, not a production backend implementation: it intentionally exposes no RPC and does not implement transaction procedures, realtime, suggestions persistence, identity authorization or deployment plumbing. Review and implement those before using it. It must be manually run by you only when desired. Test-database removal is documented in its header: `DROP SCHEMA qhl_proto CASCADE;` (not executed).

## Legacy inventory and cleanup

Existing attempts are kept intact:

- `app/live/`, `app/admin/qhl/`, `components/qhl/`, `src/qhl/`: useful shell, team/suggestion UI and socket hooks; names and concepts overlap but use different runtime contracts.
- `engine/`: existing Fastify/Socket.IO service with Supabase-backed sessions, live clock and authentication; possible future transport/auth reuse, but this runner does not import it or start it.
- `supabase/migrations/20260902120000_create_qhl_foundations.sql`: existing QHL schema; potential object/contract overlap is avoided by the distinct `qhl_proto` schema. Do not apply or modify it as part of this demo.
- `app/host-slides/`, `app/admin/host-slides/`, `components/host-slides/`, `src/host-slides/`: production importer/presenter/recap tools, integration points to retain.

No legacy move or deletion is proposed during this build. If the prototype is adopted, review the first three groups together before proposing exact archive paths. Nothing has been archived or removed.

## Added files (all under qhl_prototype/)

- `qhl_fixture.mjs` — synthetic server-only parsed fixture, ten questions and semantic slides.
- `qhl_store.mjs` — authoritative state machine, membership, save/lock, marking, swap, rulings and safe serialization.
- `qhl_server.mjs` — loopback HTTP runner, private API and explicit static allowlist.
- `qhl_player.html`, `qhl_presenter.html` — isolated player and simulator pages.
- `qhl_client.js` — lobby, shared sheet, suggestions, saving, automatic delivery, marking and scores.
- `qhl_style.css` — purple/yellow responsive treatment.
- `qhl_tests.mjs` — state-machine and real HTTP acceptance tests.
- `qhl_supabase_review.sql` — manual-review-only private storage proposal.
- `qhl_README.md` — this handoff.
- `qhl_verification.json` — baseline file preservation report.
