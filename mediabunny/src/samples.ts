import { Conversion, NullTarget, Output, WavOutputFormat, type AudioSample } from "mediabunny";
import type { Samples } from "../../media/coding.ts";
import { open, pick, tracksOf } from "./media.ts";

// Chunks decoded ahead of the reader before decoding waits.
const ahead = 16;

/**
 * Decoded sound as interleaved little-endian 32-bit floats. A conversion to
 * float WAV does the decoding, mixing and resampling; its samples are taken
 * as they pass, and the file itself is thrown away.
 */
export async function* samples(blob: Blob, request: Samples, signal?: AbortSignal): AsyncGenerator<Uint8Array> {
  signal?.throwIfAborted();
  const input = open(blob);
  const queue: Uint8Array[] = [];
  let wake = () => {};
  let drained = () => {};
  const woken = () => new Promise<void>((resolve) => (wake = resolve));
  const take = (sample: AudioSample) => {
    const options = { planeIndex: 0, format: "f32" as const };
    const bytes = new Uint8Array(sample.allocationSize(options));
    sample.copyTo(bytes, options);
    queue.push(bytes);
    wake();
    // Wait while the reader is behind; the sample goes on to the discarded file.
    return queue.length < ahead ? sample : new Promise<AudioSample>((resolve) => (drained = () => resolve(sample)));
  };

  let conversion: Conversion | undefined;
  const cancel = () => {
    void conversion?.cancel().catch(() => {});
    drained();
    wake();
  };
  signal?.addEventListener("abort", cancel);
  try {
    const track = pick(await tracksOf(input), request.stream, "audio");
    conversion = await Conversion.init({
      input,
      output: new Output({ format: new WavOutputFormat(), target: new NullTarget() }),
      video: { discard: true },
      audio: (candidate) =>
        candidate === track
          ? {
              codec: "pcm-f32",
              sampleRate: request.sample_rate || undefined,
              numberOfChannels: request.channels || undefined,
              forceTranscode: true,
              process: take,
            }
          : { discard: true },
      tags: {},
      showWarnings: false,
    });
    if (!conversion.isValid || conversion.discardedTracks.some((discarded) => discarded.track === track))
      throw new Error("This browser cannot decode the file's sound.");

    let finished = false;
    let failure: unknown;
    const running = conversion.execute().then(
      () => void (finished = true),
      (error: unknown) => void ((failure = error), (finished = true)),
    );
    void running.then(() => wake());
    while (true) {
      signal?.throwIfAborted();
      const chunk = queue.shift();
      if (chunk) {
        drained();
        yield chunk;
      } else if (finished) {
        if (failure) throw failure;
        return;
      } else {
        await woken();
      }
    }
  } catch (error) {
    throw signal?.aborted ? signal.reason : error;
  } finally {
    signal?.removeEventListener("abort", cancel);
    drained();
    if (conversion && conversion.state !== "done") await conversion.cancel().catch(() => {});
    input.dispose();
  }
}
