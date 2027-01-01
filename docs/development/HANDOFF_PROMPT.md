# Continuing development

Start with the [active phase](../workflow/active-phase.md) and [task dependencies](TASKS.md). Match the task ID to its phase prompt, acceptance criteria and result file. Use the [source of truth order](AUTHORITATIVE_ORDER.md) when a progress note disagrees with an accepted decision.

Check the current branch and working tree with `git status --short --branch`. Compare the changes with the task before editing. A progress entry describes the revision it names. Check the current implementation before relying on an earlier result.

For work on AI connections, follow the [Claude connection contract](../48_CLAUDE_CONNECTION.md) and the accepted decisions for the other providers. Distinguish a signed-out check from a completed sign-in and an edit in the running editor.

Use an isolated guest for native Electron tests. For media changes, reopen the project and verify the exported video and audio against the quality contract. Record the revision, checks run, results and remaining gaps in the phase record. Keep session notes and local file locations in the excluded `local-data/` directory.
