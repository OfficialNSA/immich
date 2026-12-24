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

## Verification

This is a private fork with a single developer and a 15 GB machine. Keep checks proportional to the change; this section overrides broader test instructions in the folder `AGENTS.md` files.

- After a change, run `mise //:verify` once at the end, no confirmation needed. It type-checks, lints and formats only the changed parts and runs only the specs next to changed files. Pass a revision to cover commits since then (`mise //:verify main~3`). While iterating, run a single spec file at most.
- Ask the user and wait for a yes before any expensive lint, test or build run: full suites (`//server:test --run`, `//web:test --run`, `//mobile:test`), `checklist`, `ci-*`, `test-medium`, `//e2e:*`, `//web:lint`, `//web:build`, cargo and Gradle builds. This also applies after merging upstream or upgrading a dependency. A push request counts as the yes for the checks under "Commit and push". Codegen that a change requires needs no confirmation.
- Write new tests only for logic that can lose or hide data (deleting, moving, trashing, stacking, backup, sync, schema migrations) and for bugs that could come back. No tests for layout, texts or simple wiring.
- Keep upstream's tests in the repo even though they rarely run; deleting them causes conflicts on every upstream merge.
- Run codegen only for what changed (`//mobile:codegen:dart`, `:pigeon`, `:translation`), not the full `//mobile:codegen` or `//mobile:checkout`.
- Build an APK only when the user asks or as part of a push, with `mise //mobile:build:apk` (arm64 only). Never run two heavy tasks (Gradle, cargo, a full suite, a web build) at the same time.

## Commit and push

- Commit every finished change right away, without asking, on the current branch and with a conventional commit message. Stage only the files that belong to the change and leave unrelated uncommitted work alone.
- Push only when the user asks. Before pushing, run `mise //:verify @{upstream}` once; it covers all unpushed commits. Do not run the full lint, check or test tasks for a push. If it already passed for the current `HEAD` and working tree, do not repeat it.
- Then build only the parts whose shipped code changed in the unpushed commits, one after the other: `mise //server:build`, `mise //web:build`, `mise //mobile:build:apk`. Skip the build when only tests, docs, i18n or tooling changed.
- `verify` does not cover two folders. If they changed, run `mise //native:lint` and `:test`, or `mise //machine-learning:lint`, `:check` and `:test`.
- If a failure comes from the unpushed commits, fix it, commit the fix and rerun only the failed check. Failures that already existed before them do not block the push: leave them alone and name them in one line. Never skip or weaken a check to hide a new failure.

## Skills

- **Regenerate the API clients**: after any change to a server controller or DTO, run `mise //:open-api`. It rebuilds the server, rewrites the OpenAPI spec, regenerates the TypeScript SDK and the Dart client. The CI job "OpenAPI Clients" fails if this is stale. If a response field became required, the Dart client also needs a backward-compatibility patch in `open-api/patch`, checked by `flutter test test/openapi_patches_coverage.dart` (job "check-mobile-patches").
- **Add a translation string**: add the key to `i18n/en.json` and `i18n/de.json`, then run `mise //:i18n:format-fix` so the files stay key-sorted (CI job "Test i18n" fails otherwise). For the mobile app also run `mise //mobile:translation`. Web keys are typed against `en.json`, so the key must exist before `tsc` passes.
