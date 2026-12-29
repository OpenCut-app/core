import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runContract } from "../../media/contract.ts";
import { createFfmpegBackend } from "../src/index.ts";

const fixtures = fileURLToPath(new URL("../../media/fixtures/", import.meta.url));
const folder = process.env.OPENCUT_FFMPEG_FOLDER;
const tool = (name: string) => (folder ? join(folder, name) : name);
const tools = { ffmpeg: tool("ffmpeg"), ffprobe: tool("ffprobe") };

function installed() {
  try {
    execFileSync(tools.ffmpeg, ["-hide_banner", "-version"], { stdio: "ignore" });
    execFileSync(tools.ffprobe, ["-hide_banner", "-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

test("the FFmpeg backend passes every contract scenario it reports", { skip: !installed() && "FFmpeg is not installed" }, async () => {
  const backend = await createFfmpegBackend(tools);
  const scratch = await mkdtemp(join(tmpdir(), "opencut-ffmpeg-"));
  try {
    let count = 0;
    const outcomes = await runContract(backend, {
      load: async (name) => join(fixtures, name),
      target: (_, container) => join(scratch, `output-${count++}.${container}`),
      size: async (path) => (await stat(path)).size,
    });
    for (const outcome of outcomes) {
      if (outcome.status !== "pass") console.log(`${outcome.status}: ${outcome.name}${outcome.detail ? ` — ${outcome.detail}` : ""}`);
    }
    assert.deepEqual(outcomes.filter((outcome) => outcome.status === "fail"), []);
    // A full build reports every scenario; none may be skipped there.
    if (process.env.OPENCUT_FULL_FFMPEG) assert.deepEqual(outcomes.filter((outcome) => outcome.status === "skip"), []);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});
