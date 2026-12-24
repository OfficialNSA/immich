# AGENTS.md

Immich monorepo: `server/` (NestJS API + job workers), `web/` (SvelteKit SPA), `mobile/` (Flutter), `native/` (Rust core for mobile), `machine-learning/` (FastAPI + ONNX), `e2e/` (API + Playwright tests), `packages/` (`@immich/sdk`, `@immich/cli`, plugin SDK/core, release scripts), `open-api/`, `i18n/`, `docs/`. Before changing code in `server/`, `web/`, `mobile/`, `native/`, `machine-learning/` or `e2e/`, read that folder's `AGENTS.md`.

## Rules

- No PRs of LLM-generated code; the human contributor must understand and be able to explain every change (see `CONTRIBUTING.md`).
- Do not generate PR titles, descriptions, issue text, review comments or discussion answers. Translating human-written text is fine.
- Never work on issues labelled `good first issue`; those PRs are closed automatically.
- Run every build, lint, test and codegen task through mise: `mise //<dir>:<task>`, root tasks as `mise //:<task>`. `mise tasks ls --all` lists them.
- Never hand-edit generated files: `open-api/immich-openapi-specs.json`, `packages/sdk/src/fetch-client.ts`, `mobile/generated/openapi/`, `server/src/queries/*.sql`, and Dart codegen (`*.g.dart`, `*.drift.dart`, `*.freezed.dart`, `router.gr.dart`, `lib/generated/`, `lib/platform/*.g.dart`).
- Always update translations together with the feature: every new or changed key gets its text in both `i18n/en.json` and `i18n/de.json`. The other locale files may be edited too; when a key is renamed or removed, do it in every locale file that has it.
- Do not add code comments. Make the code self-explanatory through naming and structure instead.
- PR titles are conventional commits. Keep a PR to one focused change.
- Sharing/asset ownership and external libraries are feature-frozen: bug fixes only.
- Renaming or removing a docs page requires an entry in `docs/static/_redirects`.

## Working with the user

This is a private fork with a single developer and a 15 GB machine. The user thinks out loud in chat and wants to send the next message quickly, but nothing broken may be committed or pushed. So checks belong to the moment, not to every message. This section overrides broader test instructions in the folder `AGENTS.md` files.

| Moment | What runs | Time |
| --- | --- | --- |
| Question, idea, discussion | nothing | 0 s |
| Code changed during a chat turn | `mise //:types` once at the end of the turn | 1-20 s |
| Commit | `mise //:verify` | 15-90 s |
| Push | `mise //:preflight` | 1-4 min |
| Upstream merge, dependency upgrade | ask first, then the full suites | 5 min and more |

- **While chatting**: make the change, run `mise //:types`, answer. No tests, lint, builds, dev servers or screenshots unless the user asks or the task is to find a bug that needs them. Fix type errors before answering. Say in one line what is not checked yet if it matters.
- **Commit** only when the user says so ("commit", "passt so", "fertig") or asks for a push. When a change looks finished or the user moves on to an unrelated topic, offer the commit in one line. Run `mise //:verify` first; it lints and formats only changed files and runs only the specs next to them. Stage only the files that belong to the change, use a conventional commit message and leave unrelated uncommitted work alone.
- **Push** only when the user asks. `mise //:preflight` checks all unpushed commits, builds the changed parts, starts the built server with a throwaway database, runs every migration and opens the main pages of the built web app in a browser. Push only after it prints `ready to push`. If it lists uncommitted files that the pushed commits need, commit them first.
- **Failures**: fix what the current change caused and rerun only the failed command. Failures that existed before do not block a commit or push; name them in one line. Never skip or weaken a check to hide a new failure.
- **Never without asking**: `checklist`, `ci-*`, `test-medium`, `//e2e:*`, `//web:lint`, full suites (`//server:test --run`, `//web:test --run`, `//mobile:test`), full `//mobile:codegen` or `//mobile:checkout`. Codegen that a change requires needs no confirmation; run only the matching task (`//mobile:codegen:dart`, `:pigeon`, `:translation`).
- **APK**: `mise //mobile:build:apk` when the user asks. `preflight` builds it only when Android, plugin or native code changed. Nothing starts the mobile app automatically, so after a larger mobile change tell the user what to try on the phone.
- `native/` and `machine-learning/` are not covered by `verify`. If they changed, run `mise //native:lint` and `:test`, or `mise //machine-learning:lint`, `:check` and `:test` before the push.
- **New tests** only for logic that can lose or hide data (deleting, moving, trashing, stacking, backup, sync, schema migrations) and for bugs that could come back. Not for layout, texts or simple wiring.
- Keep upstream's tests in the repo even though they rarely run; deleting them causes conflicts on every upstream merge.
- Never run two heavy tasks (Gradle, cargo, a full suite, a web build) at the same time.

## Skills

- **Regenerate the API clients**: after any change to a server controller or DTO, run `mise //:open-api`. It rebuilds the server, rewrites the OpenAPI spec, regenerates the TypeScript SDK and the Dart client. The CI job "OpenAPI Clients" fails if this is stale. If a response field became required, the Dart client also needs a backward-compatibility patch in `open-api/patch`, checked by `flutter test test/openapi_patches_coverage.dart` (job "check-mobile-patches").
- **Add a translation string**: add the key to `i18n/en.json` and `i18n/de.json`, then run `mise //:i18n:format-fix` so the files stay key-sorted (CI job "Test i18n" fails otherwise). For the mobile app also run `mise //mobile:translation`. Web keys are typed against `en.json`, so the key must exist before `tsc` passes.
