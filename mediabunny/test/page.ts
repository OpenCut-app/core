// The browser half of browser.test.ts: runs the shared contract and a few
// checks of this adapter's own, and hands the outcomes to the test.
import { audio, job, video, type Job } from "../../media/coding.ts";
import { runContract, type Outcome } from "../../media/contract.ts";
import { createMediabunnyBackend } from "../src/index.ts";
import { decodesSample, samples } from "../src/platform.ts";

// No MIME type: the backend must recognize files by their bytes.
const load = async (name: string) => new Blob([await (await fetch(`/fixtures/${name}`)).arrayBuffer()]);

async function run() {
  const backend = await createMediabunnyBackend();
  const outcomes: Outcome[] = await runContract(backend, { load, size: async (blob) => blob.size });
  const check = async (name: string, body: () => Promise<string | undefined>) => {
    try {
      const problem = await body();
      outcomes.push(problem ? { name, status: "fail", detail: problem } : { name, status: "pass" });
    } catch (error) {
      outcomes.push({ name, status: "fail", detail: error instanceof Error ? error.message : String(error) });
    }
  };
  const vp9 = backend.capabilities.write.some((entry) => entry.container === "webm" && entry.video.includes("vp9"));

  await check("[adapter] the fallback picture samples decode", async () => {
    const failed = [];
    for (const mime of Object.keys(samples)) if (!(await decodesSample(mime))) failed.push(mime);
    return failed.length ? `cannot decode ${failed.join(", ")}` : undefined;
  });

  if (vp9) {
    const clip: Job = job({
      container: "webm",
      duration_ms: 1000,
      video: video({ codec: "vp9", width: 320, height: 240, bit_rate: 300_000 }),
      audio: audio({ codec: "opus", stream: 1, bit_rate: 64_000 }),
    });

    await check("[adapter] an abort stops the encoding", async () => {
      const controller = new AbortController();
      const encoding = backend.encode(await load("clip.mp4"), clip, {
        signal: controller.signal,
        progress: (fraction) => fraction > 0 && controller.abort(),
      });
      const error = await encoding.then(() => undefined, (error: unknown) => error);
      return error instanceof DOMException && error.name === "AbortError" ? undefined : `ended with ${String(error)}`;
    });

    await check("[adapter] a file over its size limit is encoded again", async () => {
      const asked: number[] = [];
      const smaller = { ...clip, video: { ...clip.video!, bit_rate: 50_000 } };
      const result = await backend.encode(await load("clip.mp4"), { ...clip, size_limit: 1000 }, {
        refine: (bytes) => (asked.push(bytes), smaller),
      });
      if (asked.length !== 1) return `refine was called ${asked.length} times`;
      return result.size < asked[0]! ? undefined : `the second file (${result.size} bytes) is not smaller than ${asked[0]}`;
    });

    await check("[adapter] a video frame held as a clip keeps the sound", async () => {
      const result = await backend.encode(
        await load("clip.mp4"),
        { ...clip, duration_ms: 1000, video: video({ codec: "vp9", picture: "still", width: 160, height: 120, seek_ms: 500 }) },
      );
      const info = await backend.probe(result);
      if (result.type !== "video/webm") return `type is ${result.type}`;
      if (info.video?.width !== 160 || info.audio?.codec !== "opus") return `got ${JSON.stringify(info)}`;
      return info.duration_ms >= 900 && info.duration_ms <= 1100 ? undefined : `lasts ${info.duration_ms} ms`;
    });
  }

  await check("[adapter] sound samples follow the requested channels and stop on abort", async () => {
    let bytes = 0;
    for await (const chunk of backend.samples(await load("tone.mp3"), { stream: 0, sample_rate: 8000, channels: 2 })) bytes += chunk.length;
    // One second of stereo at 8 kHz, give or take MP3 padding.
    if (bytes < 7500 * 8 || bytes > 8800 * 8) return `decoded ${bytes / 8} stereo frames, expected about 8000`;
    const controller = new AbortController();
    const error = await (async () => {
      for await (const _ of backend.samples(await load("clip.mp4"), { stream: 1, sample_rate: 44100, channels: 2 }, controller.signal))
        controller.abort();
    })().then(() => undefined, (error: unknown) => error);
    return error instanceof DOMException && error.name === "AbortError" ? undefined : `abort ended with ${String(error)}`;
  });

  await check("[adapter] an unwritable job is refused clearly", async () => {
    const error = await backend
      .encode(await load("tone.wav"), job({ container: "wav", audio: audio({ codec: "dts" }) }))
      .then(() => undefined, (error: unknown) => error);
    return error instanceof Error && /cannot write dts/.test(error.message) ? undefined : `ended with ${String(error)}`;
  });

  return { userAgent: navigator.userAgent, capabilities: backend.capabilities, outcomes };
}

Object.assign(globalThis, { run });
