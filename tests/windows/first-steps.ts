/**
 * The first ten minutes with the INSTALLED Windows app on a throwaway machine:
 * import a clip, cut, transcribe, Magic Edit, captions, preview, export,
 * restart, reopen, record the machine's own screen. No account, no private
 * footage, synthetic picture and public speech only.
 *
 * node tests/windows/first-steps.ts seed|walk <installed.exe> <clip.mp4> <out>
 *
 * "seed" (run on an older install) makes one edited project; "walk" opens it
 * again and goes through every step. A failed step is recorded as a fault with
 * a screenshot and the walk goes on; any fault fails the run.
 *
 * URUSHI_CLAUDE_CASE says what Claude Code the machine has (latest, an old
 * version or none); URUSHI_CLAUDE_ONLY=true leaves out the video steps.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { _electron, expect } from "playwright/test";
import type { ElectronApplication, Page } from "playwright/test";
import {
  compareVersions,
  minimumClaudeCodeVersion,
} from "../../packages/claude-bridge/src/cli.ts";
import {
  exportFinished,
  openDisclosures,
  openFullEditor,
  openRefineTool,
  openStep,
} from "../native/disclosures.ts";

assert.ok(process.env.GITHUB_ACTIONS, "only for a throwaway machine");
const [mode, executablePath, clip, out] = process.argv.slice(2);
assert.ok(mode && executablePath && clip && out, "mode, app, clip and out");
const evidence = resolve(out);
await mkdir(evidence, { recursive: true });
const seedFile = join(evidence, "seed.json");
const claudeCase = process.env.URUSHI_CLAUDE_CASE || "latest";
const claudeOnly = process.env.URUSHI_CLAUDE_ONLY === "true";
const run_ = promisify(execFile);
const ffprobe = process.env.FFPROBE ?? "ffprobe";
const ffmpeg = process.env.FFMPEG ?? "ffmpeg";

const faults: string[] = [];
const notes: Record<string, unknown> = {};
let electron: ElectronApplication;
let page: Page;
let shots = 0;
let projectId = "";

const log = (text: string) => console.log(`[${mode}] ${text}`);
const shot = (name: string) =>
  page
    .screenshot({
      path: join(
        evidence,
        `${mode}-${String(++shots).padStart(2, "0")}-${name}.png`,
      ),
    })
    .catch(() => undefined);

async function step(name: string, body: () => Promise<void>) {
  log(`step ${name}`);
  const t0 = Date.now();
  try {
    await body();
    log(`ok ${name} ${Math.round((Date.now() - t0) / 1000)} s`);
    await shot(name);
  } catch (error) {
    const text = (error as Error).message.split("\n").slice(0, 8).join(" | ");
    faults.push(`${name}: ${text}`);
    log(`FAULT ${name}: ${text}`);
    await shot(`${name}-FAIL`);
  }
}

/** Steps that need the clip, FFmpeg and sound. */
const videoStep = async (name: string, body: () => Promise<void>) => {
  if (!claudeOnly) await step(name, body);
};

const browserNames = "msedge,chrome,firefox";
const powershell = async (command: string) =>
  (
    await run_("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      command,
    ])
  ).stdout;
/** Process id and program name only; never a command line or an address. */
const browsers = async () =>
  (
    await powershell(
      `Get-Process ${browserNames} -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $($_.ProcessName)" }`,
    )
  )
    .split(/\r?\n/u)
    .filter(Boolean);
/** So a browser seen later was opened by the login, and its page is gone. */
const closeBrowsers = async () => {
  await powershell(
    `Get-Process ${browserNames} -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; exit 0`,
  );
};

/**
 * Settings, Claude: the app gets a usable Claude Code (updating or installing
 * it) and the login starts. Nobody completes it. Kept as evidence: status,
 * version, buttons and the visible text, never an address or account data.
 */
async function connectClaude() {
  await page.locator("#settings").click();
  await page.locator("#settings-claude").click();
  const section = page.locator("#claude-settings");
  const stages: Array<{
    status: string;
    version: string | null;
    buttons: string[];
    text: string;
  }> = [];
  notes.claude = { case: claudeCase, stages };
  const buttons = () => section.locator("button:visible").allInnerTexts();
  /** The status now; each new one is photographed once the page shows it. */
  const stage = async () => {
    const view = await page.evaluate(async () => {
      const reply = await window.desktop.getClaude();
      return reply.ok
        ? { status: reply.value.status, version: reply.value.version }
        : { status: "failed", version: null };
    });
    const last = stages.at(-1);
    if (last?.status !== view.status || last.version !== view.version) {
      await page.waitForTimeout(1_200);
      stages.push({
        ...view,
        buttons: await buttons(),
        text: await section.innerText(),
      });
      log(`claude ${view.status} ${view.version ?? ""}`);
      await shot(`claude-${view.status}`);
    }
    return view.status;
  };
  const until = async (wanted: string[], minutes: number) => {
    await expect
      .poll(async () => wanted.includes(await stage()), {
        timeout: minutes * 60_000,
        intervals: [500],
      })
      .toBe(true);
    return stages.at(-1)!;
  };
  const settled = ["signed_out", "signed_in", "unavailable", "error"];
  let ready = await until(settled, 12);
  if (claudeCase === "none") {
    assert.equal(ready.status, "unavailable");
    assert.deepEqual(await buttons(), ["Install Claude Code"]);
    await page.locator("#claude-install").click();
    await until(["installing", "signed_out"], 1);
    ready = await until(settled, 12);
  } else if (claudeCase !== "latest") {
    assert.ok(
      stages.some((s) => s.status === "updating" && s.version === claudeCase),
      "the app did not update the old Claude Code",
    );
  }
  assert.equal(ready.status, "signed_out");
  assert.ok(
    compareVersions(ready.version!, minimumClaudeCodeVersion) >= 0,
    `version ${ready.version}`,
  );
  await expect(page.locator("#claude-sign-in")).toBeVisible();
  assert.deepEqual(await buttons(), ["Log in with Claude"]);
  assert.doesNotMatch(
    await section.innerText(),
    /terminal|command|powershell|\bnpm\b/iu,
  );
  await closeBrowsers();
  await page.waitForTimeout(3_000);
  const before = new Set(await browsers());
  await page.locator("#claude-sign-in").click();
  await until(["signing_in"], 1);
  let opened: string | undefined;
  for (const end = Date.now() + 30_000; !opened && Date.now() < end;) {
    opened = (await browsers()).find((entry) => !before.has(entry));
    if (!opened) await page.waitForTimeout(1_000);
  }
  notes.claudeLoginBrowser = opened
    ? { opened: "yes", program: opened.split(" ")[1] }
    : { opened: "no" };
  await page.waitForTimeout(5_000);
  assert.equal(await stage(), "signing_in", "the login did not stay open");
  const login = await powershell(
    "@(Get-CimInstance Win32_Process -Filter \"Name='claude.exe'\" | Where-Object { $_.CommandLine -match 'auth login --claudeai' }).Count",
  );
  notes.claudeLoginRunning = Number(login) > 0;
  await closeBrowsers();
  assert.ok(notes.claudeLoginRunning, "Claude Code's own login is not running");
  assert.ok(opened, "no browser opened for the login");
  if (claudeCase !== "latest") {
    const native = join(process.env.USERPROFILE!, ".local/bin/claude.exe");
    const reported = (await run_(native, ["--version"])).stdout.trim();
    notes.claudeNativeVersion = reported;
    assert.ok(
      compareVersions(reported.split(" ")[0]!, minimumClaudeCodeVersion) >= 0,
      `the installation reports ${reported}`,
    );
  }
  await page.locator("#claude-cancel-sign-in").click();
  await until(["signed_out"], 1);
  await page.keyboard.press("Escape");
}

async function start(save: string | null = null) {
  electron = await _electron.launch({
    executablePath: executablePath!,
    timeout: 90_000,
  });
  page = await electron.firstWindow();
  page.on("pageerror", (error) => faults.push(`page error: ${error.message}`));
  await electron.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900);
  });
  await stub(save);
  await page.waitForLoadState("domcontentloaded");
}

/** File choosers answer with the test's files. */
async function stub(save: string | null) {
  await electron.evaluate(
    ({ dialog, shell }, value) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: [value.open],
      })) as typeof dialog.showOpenDialog;
      dialog.showSaveDialog = async () =>
        value.save
          ? { canceled: false, filePath: value.save }
          : { canceled: true, filePath: "" };
      shell.showItemInFolder = () => undefined;
      shell.openPath = async () => "";
      shell.openExternal = async () => undefined;
    },
    { save, open: resolve(clip!) },
  );
}

const projects = async () => {
  const reply = await page.evaluate(() => window.desktop.listProjects());
  assert.ok(reply.ok, "listProjects failed");
  return reply.value;
};
const current = async () => {
  const found = (await projects()).find((item) => item.id === projectId);
  assert.ok(found, "the project is listed");
  return found;
};

async function seek(us: number) {
  await page.locator("#seek").evaluate((node, value) => {
    const input = node as HTMLInputElement;
    input.value = String(value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, us);
  await expect(page.locator("#preview-message")).toBeHidden({
    timeout: 120_000,
  });
}

async function plays() {
  await expect(page.locator("#play")).toBeEnabled({ timeout: 10 * 60_000 });
  await seek(0);
  await page.locator("#play").click();
  await expect
    .poll(async () => Number(await page.locator("#seek").inputValue()), {
      timeout: 30_000,
    })
    .toBeGreaterThan(1_500_000);
  await page.locator("#play").click();
  await expect(page.locator("#error")).toBeHidden();
}

async function importClip() {
  const known = new Set((await projects()).map((item) => item.id));
  await page.getByRole("button", { name: "Import video", exact: true }).click();
  await expect(page.locator("#frame")).toBeVisible({ timeout: 5 * 60_000 });
  const made = (await projects()).filter((item) => !known.has(item.id));
  assert.equal(made.length, 1, `new projects: ${made.length}`);
  projectId = made[0]!.id;
}

async function cut() {
  await expect(page.locator("#play")).toBeEnabled({ timeout: 10 * 60_000 });
  await openFullEditor(page);
  await openDisclosures(page);
  const total = (await current()).timeline.durationUs;
  await seek(10_000_000);
  await page.locator("#mark-in").click();
  await seek(15_000_000);
  await page.locator("#mark-out").click();
  await page.locator("#cut-range").click();
  await expect
    .poll(async () => (await current()).timeline.durationUs, {
      timeout: 60_000,
    })
    .toBeLessThan(total - 4_000_000);
}

const draftOf = async () => {
  const project = await current();
  return {
    sequence: project.draft.sequence,
    sha: project.draft.timelineSha256,
  };
};

async function openFromHome() {
  const row = page.locator(`#projects [data-project-id="${projectId}"]`);
  await expect
    .poll(
      async () =>
        (await row.isVisible()) || (await page.locator("#frame").isVisible()),
      { timeout: 120_000 },
    )
    .toBe(true);
  if (await row.isVisible()) await row.click();
  await expect(page.locator("#frame")).toBeVisible({ timeout: 5 * 60_000 });
}

async function exportAs(profile: string, file: string) {
  await stub(file);
  await openStep(page, "Export");
  if (await page.locator("#export-done").isVisible())
    await page.locator("#export-again").click();
  await page.locator(`[data-profile="${profile}"]`).click();
  const t0 = Date.now();
  await page.locator("#export-start").click();
  await expect(async () => {
    if (await page.locator("#export-error").isVisible())
      throw new Error(
        `export error: ${await page.locator("#export-error").textContent()}`,
      );
    await expect(page.locator("#done-actions")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15 * 60_000 });
  // Back from the Done screen to Export, where the next format is chosen.
  await exportFinished(page, 60_000);
  const seconds = Math.round((Date.now() - t0) / 1000);
  const probe = JSON.parse(
    (
      await run_(ffprobe, [
        ...["-v", "error", "-show_format", "-show_streams", "-of", "json"],
        file,
      ])
    ).stdout,
  ) as {
    format: { duration: string };
    streams: Array<{ codec_type: string; codec_name: string }>;
  };
  const decode = await run_(ffmpeg, [
    ...["-v", "error", "-nostdin", "-i", file, "-f", "null", "-"],
  ]);
  const expected = (await current()).timeline.durationUs / 1e6;
  notes[profile] = {
    seconds,
    duration: Number(probe.format.duration),
    expected,
    codecs: probe.streams.map((stream) => stream.codec_name),
    decodeErrors: decode.stderr.trim().slice(0, 300),
  };
  assert.equal(decode.stderr.trim(), "", "decode errors");
  assert.ok(probe.streams.some((stream) => stream.codec_type === "audio"));
  assert.ok(Math.abs(Number(probe.format.duration) - expected) < 1.5);
}

try {
  if (mode === "seed") {
    await start();
    await step("seed-import-and-cut", async () => {
      await importClip();
      await cut();
      await writeFile(
        seedFile,
        JSON.stringify({ projectId, ...(await draftOf()) }),
      );
    });
  } else {
    await start();
    await step("01-home", async () => {
      await expect(
        page.getByRole("button", { name: "Import video", exact: true }),
      ).toBeVisible({ timeout: 60_000 });
      await expect(
        page.getByRole("button", { name: "New recording", exact: true }),
      ).toBeVisible();
      notes.version = await electron.evaluate(({ app }) => app.getVersion());
    });
    const seed = await readFile(seedFile, "utf8").catch(() => null);
    if (seed)
      await videoStep("02-project-of-the-older-version-opens", async () => {
        const old = JSON.parse(seed) as {
          projectId: string;
          sequence: number;
          sha: string;
        };
        projectId = old.projectId;
        await openFromHome();
        assert.deepEqual(await draftOf(), {
          sequence: old.sequence,
          sha: old.sha,
        });
        await plays();
        await page.locator("#back").click();
      });
    await videoStep("03-import-and-play", async () => {
      await importClip();
      await plays();
    });
    await videoStep("04-cut-split-undo", async () => {
      await cut();
      const clips = (await current()).clips?.length ?? 0;
      await seek(20_000_000);
      await page.locator("#split-clip").click();
      await expect
        .poll(async () => (await current()).clips?.length ?? 0)
        .toBe(clips + 1);
      await page.locator("#undo-edit").click();
      await expect
        .poll(async () => (await current()).clips?.length ?? 0)
        .toBe(clips);
      await page.locator("#redo-edit").click();
      await expect
        .poll(async () => (await current()).clips?.length ?? 0)
        .toBe(clips + 1);
      await page.locator("#full-editor-done").click();
    });
    await videoStep("05-transcribe", async () => {
      await openStep(page, "Magic Edit");
      await openDisclosures(page);
      await shot("magic-edit-step");
      await page
        .getByRole("button", { name: "Transcribe locally", exact: true })
        .click();
      await expect(page.locator("#transcription-status")).toContainText(
        "Transcript complete",
        { timeout: 20 * 60_000 },
      );
    });
    await videoStep("06-magic-edit", async () => {
      await openStep(page, "Magic Edit");
      await page.locator("#magic-start").click();
      await expect(page.locator("#magic-stop")).toBeVisible({
        timeout: 60_000,
      });
      await expect(page.locator("#magic-start")).toBeVisible({
        timeout: 10 * 60_000,
      });
      notes.magicStatus = await page.locator("#magic-status").textContent();
      notes.magicError = (await page.locator("#magic-error").isVisible())
        ? await page.locator("#magic-error").textContent()
        : null;
    });
    await videoStep("07-captions-in-preview", async () => {
      await openRefineTool(page, "captions");
      await page.locator("#captions-enabled").check();
      const total = (await current()).timeline.durationUs;
      let seen = false;
      for (const fraction of [0.05, 0.2, 0.35, 0.5, 0.65, 0.8]) {
        await seek(Math.round(total * fraction));
        await page.waitForTimeout(700);
        if (await page.locator("#caption-overlay").isVisible()) {
          seen = true;
          break;
        }
      }
      assert.ok(seen, "no caption in the preview");
    });
    await step("08-claude-settings", connectClaude);
    await videoStep("09-export-smaller", async () => {
      await exportAs("smaller_mp4", join(evidence, "smaller.mp4"));
    });
    await videoStep("10-export-master", async () => {
      await exportAs("lossless_master", join(evidence, "master.mkv"));
    });
    await videoStep("11-restart-and-reopen", async () => {
      const before = await draftOf();
      await electron.close();
      await start();
      await openFromHome();
      assert.deepEqual(await draftOf(), before);
      await plays();
    });
    await videoStep("12-record-the-screen", async () => {
      await electron.close();
      await start();
      const known = new Set((await projects()).map((item) => item.id));
      await page
        .getByRole("button", { name: "New recording", exact: true })
        .click();
      const dialog = page.getByRole("dialog", { name: "New recording" });
      await expect(dialog).toBeVisible();
      await expect(page.locator("#record-start")).toBeEnabled({
        timeout: 90_000,
      });
      notes.microphones = await page
        .locator("#record-microphone option")
        .allTextContents();
      await shot("record-setup");
      await page.locator("#record-test").click();
      await expect(page.locator("#record-test-result")).toBeVisible({
        timeout: 90_000,
      });
      notes.testTake = await page.locator("#record-test-text").textContent();
      await shot("record-test");
      await page.locator("#record-start").click();
      await expect(page.locator("#record-pause")).toBeVisible({
        timeout: 60_000,
      });
      await page.waitForTimeout(15_000);
      await page.locator("#record-pause").click();
      await page.waitForTimeout(3_000);
      await page.locator("#record-pause").click();
      await page.waitForTimeout(10_000);
      await page.locator("#record-stop").click();
      await expect(dialog).toBeHidden({ timeout: 5 * 60_000 });
      await expect(page.locator("#frame")).toBeVisible({
        timeout: 5 * 60_000,
      });
      const made = (await projects()).filter((item) => !known.has(item.id));
      assert.equal(made.length, 1, `new projects: ${made.length}`);
      projectId = made[0]!.id;
      notes.takeSeconds = made[0]!.timeline.durationUs / 1e6;
      assert.ok(made[0]!.timeline.durationUs > 20e6, "take too short");
      await plays();
    });
  }
} finally {
  await electron!.close().catch(() => undefined);
  await writeFile(
    join(evidence, `result-${mode}.json`),
    JSON.stringify({ faults, notes }, null, 2),
  );
  console.log(JSON.stringify({ faults, notes }, null, 2));
}
process.exit(faults.length ? 1 : 0);
