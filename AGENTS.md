# Urushi

A standalone Electron video editor for creators who record, edit and export media with manual tools or an AI assistant.
Both edit the same draft timeline. Revision commits preserve the original media.

## Start here
Read `docs/workflow/active-phase.md` for P2 status and `docs/development/TASKS.md` for dependencies.
For takeover use `docs/development/HANDOFF_PROMPT.md`. Resolve conflicts with `docs/development/AUTHORITATIVE_ORDER.md`.
Consult the relevant accepted decisions in `docs/adr/`, phase prompt, schemas and skills in `.agents/skills/`.
Claude discovers skills via `.claude/skills/` and optional roles via `.claude/agents/`. Codex roles are in `.codex/agents/`.
Use the development goal, planning package and workflow in `docs/development/` for scope or phase changes.
State directly when a required source could not be read. Do not imply completion without evidence.

## Run, test and release
- Use Node 24.15.0 and Python 3.11. Run `npm ci --ignore-scripts` and `python -m pip install -r requirements-validation.txt`.
- Run `npm run check` and `npm run check:publication`. Follow `tests/desktop/README.md` for guest provisioning and launch.
- Sync tracked and new non-ignored files to the isolated guest. Run `npm run desktop:build` there and exercise the packaged app on Xvfb. Keep footage and evidence private. Store masters and exports outside test results.
- Recheck previously flagged content across the entire outgoing range. Hold unresolved findings for review. Verify the remote and exclude local notes, recordings and private evidence. Obtain explicit permission for history rewrites and the first product launch.
- After review, a v-prefixed version tag triggers `.github/workflows/release.yml`. Verify published assets and commit.

## Execution rule

Before you build a feature the way other editors have it, ask what the creator wants to end up with: the assistant may reach it without a panel or a manual step at all. A codec, platform or API limit counts after a try with the version named, not from memory.

Find the first incomplete dependency-safe phase. Record its task IDs. Implement the smallest complete slice. Add or update tests before claiming it works. Launch and inspect the native app in the isolated test environment whenever UI or media behavior changes. Write `docs/workflow/results/PHASE_ID.json` after all acceptance checks pass.

Do not stop at planning. Do not replace the product with a browser app, static mockup, command-line demo, or fake AI transcript.

## Product rules

- Preserve Urushi’s gold stroke and the existing executable, data and repository names. Check Import, Magic Edit, Refine, Clips, Export and Done in sequence.
- Confirm pauses and fillers against audio. Vary zooms and transitions with the material. Keep linked screen and camera layouts lossless and undoable.
- Use Rust for clips, audio, screen analysis and rendering. Supply `URUSHI_ENGINE_BINARY` in the guest when needed. Isolate speech in a stoppable process, replace interrupted transcripts and require a completion summary.

- The app is a standalone Electron desktop app.
- Browser use is for research only.
- The renderer loads packaged local content only.
- Claude account sign-in is the default AI connection under ADR 0018, implemented through the user's unmodified Claude Code CLI (`docs/48_CLAUDE_CONNECTION.md`); never handle, copy or seed Claude credentials. A real signed-in edit/Undo/Stop/restart passed (docs/48); completion through the app's own sign-in button is still pending. Real Codex app-server and the existing API-key providers remain supported alternatives.
- Source media is immutable.
- AI and manual edits target the same non-destructive draft timeline.
- Every edit is undoable until revision commit.
- Logs and technical data stay hidden from ordinary users.
- Only the current workflow step and selected tool panel are visible.
- Export and cleanup require explicit user action.

## Change synchronization

Any workflow change must update all affected:

- product and feature specs
- screen specs
- tasks and dependencies
- schemas and examples
- unit, integration, media, and native UI tests
- prompts, skills, and subagent routing
- traceability table
- reference manifest when screenshots are involved

Run the `spec-sync` skill before completing a phase.

## Testing boundary

Never launch the app on the user's host, and never use `npm run desktop:build:local` there; that opt-in is for people building the app on their own computer. Launch it in the agent's isolated desktop environment. Use Playwright Electron for deterministic automation and computer use for visual inspection of the actual native window. Use fake capture devices for repeatable tests and label any missing real hardware test honestly.

## Final workspace requirements

The project name and repository root are `ai-video-editor`. Read `docs/44_LOSSLESS_MEDIA_POLICY.md`, `docs/45_OPEN_SOURCE_DEVELOPMENT.md`, and `docs/references/IMPLEMENTATION_NOTES.md` before implementation. They resolve the latest quality, publishing, and screenshot requirements.

Default media operations must not add lossy encoding. Verify the lossless boundary instead of trusting codec names. The renderer must not quietly reduce precision for a master. Preview quality and export quality are separate settings.

Remove persistent Ready, All systems operational, project-status footers, hero titles, repeated headings, and decorative explanations. Useful control labels, capture indicators, save failures, and relevant progress remain.

Before UI changes, including branding, generate and inspect previews from current screens in `docs/design/ui-previews`. Compare the implemented native window to the selected preview. Use current reference images before previous images. Their layout inspiration does not authorize reproducing their incorrect codec labels, contradictory timings, excessive panels, or sample conversation claims. All shipped buttons operate on real state.

Publish reviewed working slices to the existing public repository throughout development. Do not claim remote publication without a verified remote commit. Keep private media, credentials, and private test evidence out of Git.

Use `lossless-media`, `reference-fidelity`, and `open-source-development` skills for these surfaces. The main agent owns integration and reviews all subagent changes. Delegate bounded tasks with explicit files, constraints, expected output, and checks. Do not invent a runtime-specific subagent API.

Never use Astra agents. Do not spawn GPT-6 Astra implementation subagents or choose Astra for native Codex child tests. The Codex subscription path defaults to a runtime-discovered Luna model with high reasoning; if unavailable, show an actionable selection state instead of silently choosing another model.
