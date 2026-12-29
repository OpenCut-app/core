import { execFile, spawn } from "node:child_process";
import { readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type { Capabilities, EncodeOptions, Frames, Info, Job, MediaBackend, Samples } from "../../media/coding.ts";
import { encodeArguments, frameArguments, localInput, sampleArguments, twoPass } from "./arguments.ts";
import { capabilitiesOf, codecNames, formatNames, type Build } from "./capabilities.ts";
import { describe, legacyScript, probeEntries, type Probe } from "./probe.ts";
import { containers } from "./vocabulary.ts";
import { heif, photoshop } from "./wrap.ts";

export { capabilitiesOf, type Build } from "./capabilities.ts";
export { encodeArguments } from "./arguments.ts";

const execute = promisify(execFile);

export interface Tools {
  ffmpeg: string;
  ffprobe: string;
}

/** What the installed FFmpeg lists, from its encoder, decoder and format tables. */
export async function inspectBuild(ffmpeg: string): Promise<Build> {
  const list = async (table: string) =>
    (await execute(ffmpeg, ["-hide_banner", table], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 })).stdout;
  const [encoders, decoders, muxers, demuxers] = await Promise.all(
    ["-encoders", "-decoders", "-muxers", "-demuxers"].map(list),
  );
  return {
    encoders: codecNames(encoders),
    decoders: codecNames(decoders),
    muxers: formatNames(muxers),
    demuxers: formatNames(demuxers),
  };
}

async function run(
  executable: string,
  args: string[],
  signal?: AbortSignal,
  elapsed?: (ms: number) => void,
) {
  signal?.throwIfAborted();
  const child = spawn(executable, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  const cancel = () => child.kill();
  signal?.addEventListener("abort", cancel, { once: true });
  let errorText = "";
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    errorText = (errorText + chunk).slice(-4096);
  });
  let partial = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    const lines = (partial + chunk).split("\n");
    partial = lines.pop()!;
    for (const line of lines) {
      const match = /^out_time_us=(\d+)/.exec(line);
      if (match) elapsed?.(Number(match[1]) / 1000);
    }
  });
  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });
    signal?.throwIfAborted();
    if (code !== 0) throw new Error(errorText.trim() || `FFmpeg stopped with code ${code}.`);
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

// APNG stores delays on individual frames and has no container duration.
async function animationSeconds(ffprobe: string, path: string, signal?: AbortSignal) {
  const { stdout } = await execute(
    ffprobe,
    [
      "-v",
      "error",
      ...localInput,
      "-select_streams",
      "v:0",
      "-show_entries",
      "packet=pts_time,duration_time",
      "-of",
      "csv=p=0",
      "-i",
      path,
    ],
    { windowsHide: true, signal, maxBuffer: 16 * 1024 * 1024 },
  );
  const [start, delay] = stdout.trimEnd().split("\n").at(-1)!.split(",").map(Number);
  return start + delay;
}

export class FfmpegBackend implements MediaBackend<string> {
  readonly tools: Tools;
  readonly capabilities: Capabilities;

  constructor(tools: Tools, build: Build) {
    this.tools = tools;
    this.capabilities = capabilitiesOf(build);
  }

  async probe(path: string, signal?: AbortSignal): Promise<Info> {
    const { stdout } = await execute(
      this.tools.ffprobe,
      ["-v", "error", ...localInput, "-show_entries", probeEntries, "-of", "json", "-i", path],
      { windowsHide: true, signal },
    ).catch((error) => {
      signal?.throwIfAborted();
      throw new Error("Cannot read this media file. It may be damaged or unsupported.", { cause: error });
    });
    const probe: Probe = JSON.parse(stdout);
    return describe(probe, path, () => animationSeconds(this.tools.ffprobe, path, signal));
  }

  async encode(input: string, job: Job, options: EncodeOptions<string> = {}): Promise<string> {
    const { signal, progress, refine, target } = options;
    if (!target) throw new Error("Choose where to write the converted file.");
    const container = containers[job.container];
    if (!container) throw new Error(`Cannot write ${job.container} files.`);
    let source = input;
    let cues: string | undefined;
    if (job.subtitle?.codec === "ass" && (await legacyScript(input))) {
      // FFmpeg would copy the legacy script header and styles verbatim. Decode
      // the timed cues through SubRip so the ASS writer generates v4+ styles.
      cues = target + ".cues.srt";
      await run(this.tools.ffmpeg, encodeArguments(input, { ...job, container: "srt", subtitle: { codec: "subrip", stream: job.subtitle.stream } }, cues), signal);
      source = cues;
      job = { ...job, subtitle: { ...job.subtitle, stream: 0 } };
    }
    const staged = target.endsWith("." + container.extension) ? target : `${target}.${container.extension}`;
    const passLog = join(dirname(target), "stats");
    const passes = twoPass(job) ? ([1, 2] as const) : ([0] as const);
    try {
      for (const pass of passes) {
        await run(this.tools.ffmpeg, encodeArguments(source, job, staged, pass, passLog), signal, (ms) => {
          if (job.duration_ms) progress?.(((pass === 2 ? 1 : 0) + Math.min(ms / job.duration_ms, 1)) / passes.length);
        });
      }
      let { size } = await stat(staged);
      if (job.size_limit && size > job.size_limit && refine) {
        const adjusted = refine(size);
        if (adjusted) {
          // A second encode reuses the first pass's analysis.
          await unlink(staged);
          await run(this.tools.ffmpeg, encodeArguments(source, adjusted, staged, twoPass(adjusted) ? 2 : 0, passLog), signal);
          size = (await stat(staged)).size;
          job = adjusted;
        }
      }
      if (!size) throw new Error("The encoder returned an empty file.");
      signal?.throwIfAborted();
      const { width = 0, height = 0 } = job.video ?? {};
      if (job.container === "heif") await writeFile(target, heif(await readFile(staged), width, height));
      else if (job.container === "psd") await writeFile(target, photoshop(await readFile(staged), width, height));
      else if (staged !== target) await rename(staged, target);
      return target;
    } finally {
      if (staged !== target) await unlink(staged).catch(() => {});
      if (cues) await unlink(cues).catch(() => {});
    }
  }

  async frames(path: string, request: Frames, signal?: AbortSignal): Promise<Uint8Array[]> {
    signal?.throwIfAborted();
    const { stream, width, height, count, every, seek_ms } = request;
    const size = width * height;
    const { stdout } = await execute(
      this.tools.ffmpeg,
      frameArguments(path, stream, width, height, count, every, seek_ms),
      { encoding: "buffer", signal, windowsHide: true, maxBuffer: size * count + 4096 },
    );
    return Array.from({ length: Math.floor(stdout.length / size) }, (_, i) => stdout.subarray(i * size, (i + 1) * size));
  }

  async *samples(path: string, request: Samples, signal?: AbortSignal): AsyncIterable<Uint8Array> {
    signal?.throwIfAborted();
    const decoder = spawn(this.tools.ffmpeg, sampleArguments(path, request), {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let errorText = "";
    decoder.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      errorText = (errorText + chunk).slice(-4096);
    });
    const exit = new Promise<number | null>((resolve, reject) => {
      decoder.once("error", reject);
      decoder.once("close", resolve);
    });
    const stop = () => decoder.kill();
    signal?.addEventListener("abort", stop, { once: true });
    try {
      for await (const chunk of decoder.stdout) yield chunk as Buffer;
      const code = await exit;
      signal?.throwIfAborted();
      if (code !== 0) throw new Error(errorText.trim() || `FFmpeg stopped with code ${code}.`);
    } finally {
      signal?.removeEventListener("abort", stop);
      decoder.kill();
    }
  }
}

/** A backend for the given executables, with what their build reports. */
export async function createFfmpegBackend(tools: Tools, build?: Build) {
  return new FfmpegBackend(tools, build ?? (await inspectBuild(tools.ffmpeg)));
}
