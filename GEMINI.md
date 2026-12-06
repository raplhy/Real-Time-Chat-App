# GEMINI.md — PulseChat Gemini CLI Entrypoint

Authoritative Gemini CLI bootstrap for **PulseChat**. All engineering rules, technical invariants, approved dependencies, and 3-tier shell command policies live in `AGENTS.md` and are **delegated by reference**—never duplicated here.

---

## 1. Startup Context Loading Order

At the start of every Gemini CLI session or subagent dispatch, read these files in exact order before inspecting or writing code:

1. `AGENTS.md` — Mandatory rulebook (layering, dependency freeze, 3-tier command policy, non-negotiable invariants, Review Focus, verification gates).
2. `docs/PHASES.md` — Active sprint, next executable task (`Task 1`–`Task 15`), strict sprint fence, DoD ledger, and Review Focus verification status.
3. `docs/MEMORY.md` — Locked architectural decision register (`D-01`–`D-10`), active session handoff snapshot, and known pitfalls.
4. The active task section in `docs/superpowers/plans/2026-12-05-real-time-chat-app.md` plus only the specific contract section needed from `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, or `docs/api-specification.yaml`.

### Source-of-Truth Precedence
Resolve any ambiguity strictly top-down:
1. `docs/PRD.md`
2. `docs/superpowers/plans/2026-12-05-real-time-chat-app.md`
3. `AGENTS.md`
4. `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/api-specification.yaml`
5. Existing verified repository code (only where consistent with #1–#4)

Living trackers (`docs/PHASES.md`, `docs/MEMORY.md`) record progress and lessons learned; they never override locked specifications.

---

## 2. Gemini CLI Execution Protocol

- **One Task at a Time:** Execute strictly one numbered task sequentially from `Task 1` through `Task 15` across `Sprint 1`–`Sprint 7` (Mon Dec 7 – Sun Dec 13, 2026). Never start Sprint `N+1` while any Sprint `N` test or DoD gate is red.
- **Fail-First Vitest TDD:** Write failing tests first, confirm failure output, implement minimal passing code inside the active sprint fence, and verify green pass. Keep server tests isolated on `mongodb-memory-server` (guarded by `assertSafeTestDbUri()`) with clean `cleanup()` teardown and zero open handles.
- **Fresh Pre-Commit Verification Gate:** Run and read fresh exit-`0` output for `npm --prefix server run typecheck` / `npm --prefix server test` (when `server/` changes) and `npm --prefix client run typecheck` / `npm --prefix client test` (when `client/` changes) before every commit.
- **Zero Silent Scope Expansion:** Never add unlisted packages, UI kits, unauthorized REST routes, or out-of-scope features. Stop immediately and ask the user whenever requirements conflict, a dependency is missing, or a task requires touching a locked contract.
- **Mandatory Post-Task Sync:** Immediately after committing a verified task, update `docs/PHASES.md` (status, commit hash, typecheck/Vitest pass, Review Focus & sprint DoD checkboxes, next-task pointer) and `docs/MEMORY.md` (append `Task Completion Log` row, refresh `Active Session Handoff`, log any newly discovered pitfall).

---

## 3. Canonical Documentation Coverage Map

Use this single-source-of-truth lookup table. Do **not** search for or create duplicate governance files.

| Governance Topic | Canonical Authoritative File(s) |
| :--- | :--- |
| Agent rules, dependency freeze & command policy | `AGENTS.md` (Gemini CLI entrypoint: `GEMINI.md`) |
| System architecture, runtime topology & failure modes | `docs/ARCHITECTURE.md` |
| Data model, MongoDB schemas & indexes | `docs/PRD.md` (Sec. 3.4), `docs/ARCHITECTURE.md` (Sec. 5) |
| REST API & Socket.io wire contracts | `docs/api-specification.yaml`, `docs/PRD.md` (Sec. 3.5–3.6) |
| Environment variable templates | `server/.env.example`, `client/.env.example` (`docs/PRD.md` Sec. 7.2) |
| Development, testing & deployment workflow | `README.md`, `docs/PRD.md` (Sec. 6–7), `docs/superpowers/plans/2026-12-05-real-time-chat-app.md` |
| Coding standards & pre-commit verification gates | `AGENTS.md` (Sec. 5 & 7) |
| Security, rate limits, XSS & CORS guardrails | `docs/PRD.md` (Sec. 4), `docs/ARCHITECTURE.md` (Sec. 7), `AGENTS.md` (Sec. 6) |
| Architecture decisions & discovered pitfalls | `docs/MEMORY.md` (Sec. 2 & 5) |
| Task progress, sprint DoD & Review Focus log | `docs/PHASES.md` |
| UI design system, dark tokens & accessibility | `docs/DESIGN_SYSTEM.md`, `docs/PRD.md` (Sec. 5) |
| Human & recruiter onboarding | `README.md` |

> **Redundant Files Explicitly Omitted (Never Create):** `docs/architecture.md` (Windows case-insensitive collision with `docs/ARCHITECTURE.md`), `docs/data-model.md`, `docs/api-contracts.md`, `docs/development-workflow.md`, `docs/ai-workflow.md`, `docs/coding-standards.md`, `docs/security.md`, `docs/decisions/ADR-0001-*.md`, `docs/task-log.md`, `docs/ui-guidelines.md`, `docs/onboarding.md`, merged root `.env.example`, and `.cursor/rules/*.mdc`.

---

## 4. Hard Do-Not-Touch Guardrails

- **Protect Locked Specifications:** Never modify, overwrite, rename, or duplicate `docs/PRD.md`, `docs/superpowers/plans/2026-12-05-real-time-chat-app.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `docs/api-specification.yaml`, `LICENSE`, or previously verified sprint code unless explicitly approved by the user or listed in the active task's `Modify:` section.
- **Protect Production & Atlas Databases:** Never execute Vitest or any automated test against a production, development, or MongoDB Atlas URI.
- **Protect Secrets:** Never read, print, commit, or mutate real `.env` files (`server/.env`, `client/.env`, or production secrets). Only `.env.example` templates are tracked in Git.
- **Respect `AGENTS.md` Command Tiers:** Always ask user approval for Tier-2 actions and never execute Tier-3 forbidden commands.
