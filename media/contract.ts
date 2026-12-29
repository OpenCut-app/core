// Scenarios every backend must pass for the work it reports. Each adapter's
// tests run them in their own environment: FFmpeg in Node, Mediabunny in a
// browser. A scenario a backend does not report is skipped, never failed.
import { audio, job, reads, video, writes, type Info, type Job, type MediaBackend, type Stream } from "./coding.ts";

export interface Fixture {
  name: string;
  container: string;
  streams: [Stream, string][];
  info: Expectation;
}

/** The files in `fixtures/`. */
export const fixtures: Fixture[] = [
  {
    name: "clip.mp4",
    container: "mp4",
    streams: [
      ["video", "h264"],
      ["audio", "aac"],
    ],
    info: {
      duration: [900, 1100],
      video: { codec: "h264", width: 320, height: 240, frame_rate: 30, still: false },
      audio: { codec: "aac", channels: 2, sample_rate: 44100 },
    },
  },
  {
    name: "clip.webm",
    container: "webm",
    streams: [
      ["video", "vp9"],
      ["audio", "opus"],
    ],
    info: {
      duration: [900, 1100],
      video: { codec: "vp9", width: 320, height: 240, still: false },
      audio: { codec: "opus", channels: 2, sample_rate: 48000 },
    },
  },
  {
    name: "tone.mp3",
    container: "mp3",
    streams: [["audio", "mp3"]],
    info: { duration: [900, 1100], video: null, audio: { codec: "mp3", channels: 2, sample_rate: 44100 } },
  },
  {
    name: "tone.wav",
    container: "wav",
    streams: [["audio", "pcm_s16le"]],
    info: { duration: [990, 1010], video: null, audio: { codec: "pcm_s16le", channels: 1, sample_rate: 22050 } },
  },
  {
    name: "picture.png",
    container: "png",
    streams: [["image", "png"]],
    info: { video: { codec: "png", width: 64, height: 48, still: true }, audio: null },
  },
];

/** Facts about a file. Unlisted fields are not checked; `null` means absent. */
export interface Expectation {
  container?: string;
  duration?: [number, number];
  video?: { codec?: string; width?: number; height?: number; frame_rate?: number; still?: boolean } | null;
  audio?: { codec?: string; channels?: number; sample_rate?: number } | null;
  /** Bytes the file may take at most. */
  bytes?: number;
}

export interface Scenario {
  name: string;
  input: string;
  job: Job;
  expect: Expectation;
}

const picture = (fields: Parameters<typeof video>[0]) => video(fields);

export const scenarios: Scenario[] = [
  {
    name: "MP4 becomes a smaller WebM with VP9 and Opus",
    input: "clip.mp4",
    job: job({
      container: "webm",
      duration_ms: 1000,
      video: picture({ codec: "vp9", stream: 0, width: 160, height: 120, bit_rate: 200_000 }),
      audio: audio({ codec: "opus", stream: 1, bit_rate: 64_000 }),
    }),
    expect: {
      container: "webm",
      duration: [800, 1200],
      video: { codec: "vp9", width: 160, height: 120, still: false },
      audio: { codec: "opus", channels: 2 },
    },
  },
  {
    name: "WebM becomes MP4 with H.264 and AAC",
    input: "clip.webm",
    job: job({
      container: "mp4",
      duration_ms: 1000,
      video: picture({ codec: "h264", stream: 0, width: 320, height: 240, bit_rate: 400_000 }),
      audio: audio({ codec: "aac", stream: 1, bit_rate: 96_000 }),
    }),
    expect: {
      container: "mp4",
      duration: [800, 1200],
      video: { codec: "h264", width: 320, height: 240 },
      audio: { codec: "aac", channels: 2 },
    },
  },
  {
    name: "a frame rate cap drops frames without shortening the clip",
    input: "clip.mp4",
    job: job({
      container: "webm",
      duration_ms: 1000,
      video: picture({ codec: "vp9", stream: 0, width: 320, height: 240, max_frame_rate: 15, bit_rate: 200_000 }),
    }),
    expect: { container: "webm", duration: [800, 1200], video: { codec: "vp9", width: 320, height: 240 }, audio: null },
  },
  {
    name: "MP3 becomes 16-bit WAV",
    input: "tone.mp3",
    job: job({ container: "wav", duration_ms: 1000, audio: audio({ codec: "pcm_s16le", stream: 0 }) }),
    expect: {
      container: "wav",
      duration: [900, 1100],
      video: null,
      audio: { codec: "pcm_s16le", channels: 2, sample_rate: 44100 },
    },
  },
  {
    name: "WAV becomes mono MP3 at a lower rate",
    input: "tone.wav",
    job: job({
      container: "mp3",
      duration_ms: 1000,
      audio: audio({ codec: "mp3", stream: 0, bit_rate: 64_000, channels: 1 }),
    }),
    expect: { container: "mp3", duration: [900, 1200], video: null, audio: { codec: "mp3", channels: 1 } },
  },
  {
    name: "MP4 sound becomes Opus in Ogg, without the picture",
    input: "clip.mp4",
    job: job({ container: "opus", duration_ms: 1000, audio: audio({ codec: "opus", stream: 1, bit_rate: 64_000 }) }),
    expect: { duration: [800, 1200], video: null, audio: { codec: "opus", channels: 2 } },
  },
  {
    name: "PNG becomes a WebP still",
    input: "picture.png",
    job: job({ container: "webp", video: picture({ codec: "webp", still: true, width: 32, height: 24, quality: 80 }) }),
    expect: { container: "webp", video: { codec: "webp", width: 32, height: 24, still: true }, audio: null },
  },
  {
    name: "PNG becomes a JPEG still",
    input: "picture.png",
    job: job({ container: "jpeg", video: picture({ codec: "jpeg", still: true, width: 64, height: 48, quality: 82 }) }),
    expect: { container: "jpeg", video: { codec: "jpeg", width: 64, height: 48, still: true }, audio: null },
  },
  {
    name: "a video frame becomes a PNG still",
    input: "clip.mp4",
    job: job({
      container: "png",
      video: picture({ codec: "png", still: true, stream: 0, width: 160, height: 120, seek_ms: 500 }),
    }),
    expect: { container: "png", video: { codec: "png", width: 160, height: 120, still: true }, audio: null },
  },
  {
    name: "a still becomes a two-second clip",
    input: "picture.png",
    job: job({
      container: "webm",
      duration_ms: 2000,
      video: picture({ codec: "vp9", picture: "still", width: 64, height: 48, frame_rate: 30, bit_rate: 100_000 }),
    }),
    expect: { container: "webm", duration: [1800, 2200], video: { codec: "vp9", width: 64, height: 48 }, audio: null },
  },
];

export interface Outcome {
  name: string;
  status: "pass" | "skip" | "fail";
  detail?: string;
}

/** The stream kinds and codecs a job writes, for capability checks. */
export function written(job: Job): [Stream, string][] {
  const streams: [Stream, string][] = [];
  if (job.video) streams.push([job.video.still ? "image" : "video", job.video.codec]);
  if (job.audio) streams.push(["audio", job.audio.codec]);
  if (job.subtitle) streams.push(["subtitle", job.subtitle.codec]);
  return streams;
}

export function compare(info: Info, expected: Expectation, bytes?: number): string[] {
  const problems: string[] = [];
  const check = (label: string, actual: unknown, wanted: unknown) => {
    if (wanted !== undefined && actual !== wanted) problems.push(`${label} is ${actual}, expected ${wanted}`);
  };
  check("container", info.container, expected.container);
  if (expected.duration) {
    const [low, high] = expected.duration;
    if (info.duration_ms < low || info.duration_ms > high)
      problems.push(`duration is ${info.duration_ms} ms, expected ${low}–${high}`);
  }
  for (const kind of ["video", "audio"] as const) {
    const wanted = expected[kind];
    const actual = info[kind];
    if (wanted === undefined) continue;
    if (wanted === null) {
      if (actual) problems.push(`has an unexpected ${kind} stream`);
      continue;
    }
    if (!actual) {
      problems.push(`has no ${kind} stream`);
      continue;
    }
    for (const [key, value] of Object.entries(wanted)) {
      const field =
        key === "frame_rate" && "frame_rate_n" in actual
          ? Math.round(actual.frame_rate_n / actual.frame_rate_d)
          : (actual as unknown as Record<string, unknown>)[key];
      check(`${kind} ${key}`, field, value);
    }
  }
  if (expected.bytes !== undefined && bytes !== undefined && bytes > expected.bytes)
    problems.push(`is ${bytes} bytes, expected at most ${expected.bytes}`);
  return problems;
}

export interface Harness<File> {
  load(name: string): Promise<File>;
  /** Where a backend that writes named files puts a scenario's output. */
  target?(scenario: string, container: string): File;
  /** Size of a written file, for size checks. */
  size?(file: File): Promise<number>;
}

/** Run every scenario against one backend. Never throws: failures are outcomes. */
export async function runContract<File>(backend: MediaBackend<File>, harness: Harness<File>): Promise<Outcome[]> {
  const caps = backend.capabilities;
  const outcomes: Outcome[] = [];
  const readable = (fixture: Fixture) => fixture.streams.every(([kind, codec]) => reads(caps, fixture.container, kind, codec));
  const attempt = async (name: string, body: () => Promise<string[]>) => {
    try {
      const problems = await body();
      outcomes.push(problems.length ? { name, status: "fail", detail: problems.join("; ") } : { name, status: "pass" });
    } catch (error) {
      outcomes.push({ name, status: "fail", detail: error instanceof Error ? error.message : String(error) });
    }
  };

  for (const fixture of fixtures) {
    const name = `probes ${fixture.name}`;
    if (!readable(fixture)) outcomes.push({ name, status: "skip", detail: "not readable" });
    else await attempt(name, async () => compare(await backend.probe(await harness.load(fixture.name)), fixture.info));
  }

  for (const scenario of scenarios) {
    const fixture = fixtures.find((f) => f.name === scenario.input)!;
    const unsupported = written(scenario.job).find(
      ([kind, codec]) => !writes(caps, scenario.job.container, kind, codec),
    );
    const picture = scenario.job.video?.picture;
    if (!readable(fixture) || unsupported || (picture && !caps.pictures.includes(picture))) {
      const reason = !readable(fixture)
        ? `cannot read ${fixture.name}`
        : unsupported
          ? `does not write ${unsupported[1]} ${unsupported[0]} in ${scenario.job.container}`
          : `does not draw ${picture} pictures`;
      outcomes.push({ name: scenario.name, status: "skip", detail: reason });
      continue;
    }
    await attempt(scenario.name, async () => {
      let fraction = -1;
      const output = await backend.encode(await harness.load(fixture.name), scenario.job, {
        target: harness.target?.(scenario.name, scenario.job.container),
        progress: (value) => {
          if (value < 0 || value > 1) throw new Error(`progress ${value} is outside 0–1`);
          fraction = value;
        },
      });
      const info = await backend.probe(output);
      const problems = compare(info, scenario.expect, harness.size ? await harness.size(output) : undefined);
      if (scenario.job.duration_ms && !scenario.job.video?.still && fraction < 0)
        problems.push("reported no progress");
      return problems;
    });
  }

  const clip = fixtures.find((fixture) => fixture.name === "clip.mp4")!;
  if (readable(clip)) {
    await attempt("samples small gray frames", async () => {
      const frames = await backend.frames(await harness.load(clip.name), {
        stream: 0,
        width: 16,
        height: 9,
        count: 3,
        every: 5,
        seek_ms: 0,
      });
      const problems: string[] = [];
      if (frames.length !== 3) problems.push(`returned ${frames.length} frames, expected 3`);
      if (frames.some((frame) => frame.length !== 144)) problems.push("a frame is not 16 × 9 bytes");
      // testsrc2 is colorful: a frame of one flat value means nothing was decoded.
      if (frames.some((frame) => frame.every((value) => value === frame[0]))) problems.push("a frame is blank");
      return problems;
    });
  }
  const tone = fixtures.find((fixture) => fixture.name === "tone.wav")!;
  if (readable(tone)) {
    await attempt("decodes sound as float samples at a requested rate", async () => {
      let bytes = 0;
      let peak = 0;
      let carry = new Uint8Array(0);
      for await (const chunk of backend.samples(await harness.load(tone.name), { stream: 0, sample_rate: 16000, channels: 1 })) {
        const data = new Uint8Array(carry.length + chunk.length);
        data.set(carry);
        data.set(chunk, carry.length);
        const whole = data.length - (data.length % 4);
        const view = new DataView(data.buffer, data.byteOffset, whole);
        for (let at = 0; at < whole; at += 4) peak = Math.max(peak, Math.abs(view.getFloat32(at, true)));
        carry = data.slice(whole);
        bytes += chunk.length;
      }
      const problems: string[] = [];
      // One second of mono sound at 16 kHz, give or take encoder padding.
      if (bytes < 15000 * 4 || bytes > 17000 * 4) problems.push(`decoded ${bytes / 4} samples, expected about 16000`);
      if (peak < 0.1 || peak > 1.01) problems.push(`peak level ${peak.toFixed(3)} is not a decoded tone`);
      return problems;
    });
  }
  return outcomes;
}
