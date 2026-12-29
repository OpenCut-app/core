import {
  BufferTarget,
  CanvasSource,
  Conversion,
  Output,
  Quality,
  QUALITY_HIGH,
  type ConversionAudioOptions,
  type ConversionVideoOptions,
  type DiscardedTrack,
  type InputAudioTrack,
  type InputVideoTrack,
} from "mediabunny";
import { writes, type Audio, type Capabilities, type EncodeOptions, type Job, type Video } from "../../media/coding.ts";
import { imageOf, open, pick, tracksOf } from "./media.ts";
import { audioCodec, container, image, isPcm, videoCodec, type Container } from "./names.ts";
import { draw, fit, picture, writePicture } from "./pictures.ts";
import { outputFormat } from "./platform.ts";

export async function encode(
  capabilities: Capabilities,
  blob: Blob,
  job: Job,
  options: EncodeOptions<Blob> = {},
): Promise<Blob> {
  check(capabilities, job);
  let result = await encodeOnce(blob, job, options);
  if (job.size_limit && result.size > job.size_limit && options.refine) {
    const refined = options.refine(result.size);
    if (refined) {
      check(capabilities, refined);
      result = await encodeOnce(blob, refined, options);
    }
  }
  return result;
}

/** Refuse a job this backend did not report it can write. */
function check(capabilities: Capabilities, job: Job) {
  const streams: [string, "video" | "image" | "audio" | "subtitle", string][] = [];
  if (job.video) streams.push([job.video.still ? "picture" : "video", job.video.still ? "image" : "video", job.video.codec]);
  if (job.audio) streams.push(["sound", "audio", job.audio.codec]);
  if (job.subtitle) streams.push(["subtitles", "subtitle", job.subtitle.codec]);
  if (!streams.length) throw new Error("The job writes nothing.");
  for (const [label, kind, codec] of streams) {
    if (!writes(capabilities, job.container, kind, codec))
      throw new Error(`This browser cannot write ${codec} ${label} in a ${job.container} file.`);
  }
  if (job.video?.picture === "waveform") throw new Error("Drawing sound as a waveform is not supported.");
}

async function encodeOnce(blob: Blob, job: Job, options: EncodeOptions<Blob>): Promise<Blob> {
  options.signal?.throwIfAborted();
  if (job.video?.still) {
    const result = await writePicture(blob, job.video, image(job.container)!);
    options.progress?.(1);
    return result;
  }
  if (job.video?.picture === "still") return hold(blob, job, options);
  if (await imageOf(blob)) throw new Error("A picture has no moving video or sound to convert.");
  return convert(blob, job, options);
}

const quality = (bitRate: number, perceptual: number) =>
  bitRate > 0 ? new Quality({ bitrate: bitRate }) : perceptual > 0 ? new Quality(perceptual / 100) : undefined;

async function videoOptions(track: InputVideoTrack, video: Video): Promise<ConversionVideoOptions> {
  let frameRate = video.frame_rate || undefined;
  if (!frameRate && video.max_frame_rate) {
    const { bestGuessFrameRate } = await track.computeFrameRateMetrics();
    if (bestGuessFrameRate > video.max_frame_rate + 0.01) frameRate = video.max_frame_rate;
  }
  return {
    codec: videoCodec(video.codec),
    width: video.width || undefined,
    height: video.height || undefined,
    fit: video.width && video.height ? "fill" : undefined,
    frameRate,
    quality: quality(video.bit_rate, video.quality),
    // A copied stream would ignore the planned rate.
    forceTranscode: video.bit_rate > 0,
  };
}

function audioOptions(audio: Audio): ConversionAudioOptions {
  const codec = audioCodec(audio.codec)!;
  const lossy = !isPcm(codec) && codec !== "flac";
  return {
    codec,
    numberOfChannels: audio.channels || undefined,
    sampleRate: audio.sample_rate || undefined,
    quality: lossy ? quality(audio.bit_rate, 0) : undefined,
    forceTranscode: lossy && audio.bit_rate > 0,
  };
}

function discardReason({ reason, track }: DiscardedTrack, job: Job) {
  const kind = track.type === "video" ? "video" : "sound";
  switch (reason) {
    case "unknown_source_codec":
      return `The file's ${kind} is in an unknown codec.`;
    case "undecodable_source_codec":
      return `This browser cannot decode the file's ${kind}.`;
    case "no_encodable_target_codec":
      return `This browser cannot encode the ${kind} as asked.`;
    default:
      return `The file's ${kind} cannot be written to a ${job.container} file.`;
  }
}

interface Run {
  output: Output<ReturnType<typeof outputFormat>, BufferTarget>;
  conversion?: Conversion;
}

/** Run `body`, and on any error or abort stop the conversion and the output. */
async function guarded(entry: Container, options: EncodeOptions<Blob>, body: (run: Run) => Promise<void>) {
  const run: Run = { output: new Output({ format: outputFormat(entry.format), target: new BufferTarget() }) };
  const cancel = () => void run.conversion?.cancel().catch(() => {});
  options.signal?.addEventListener("abort", cancel);
  try {
    await body(run);
    options.signal?.throwIfAborted();
    const hasVideo = run.output.tracks.some((track) => track.type === "video");
    return new Blob([run.output.target.buffer!], { type: hasVideo ? entry.mime : entry.audioMime });
  } catch (error) {
    throw options.signal?.aborted ? options.signal.reason : error;
  } finally {
    options.signal?.removeEventListener("abort", cancel);
    if (run.conversion && run.conversion.state !== "done") await run.conversion.cancel().catch(() => {});
    if (run.output.state !== "finalized" && run.output.state !== "canceled") await run.output.cancel().catch(() => {});
  }
}

const progress = (options: EncodeOptions<Blob>) => (fraction: number) =>
  options.progress?.(Math.min(1, Math.max(0, fraction)));

/** A timed file from a timed file. */
async function convert(blob: Blob, job: Job, options: EncodeOptions<Blob>) {
  const input = open(blob);
  try {
    return await guarded(container(job.container)!, options, async (run) => {
      const tracks = await tracksOf(input);
      const videoTrack = job.video ? pick(tracks, job.video.stream, "video") : undefined;
      const audioTrack = job.audio ? pick(tracks, job.audio.stream, "audio") : undefined;
      const video = videoTrack && (await videoOptions(videoTrack, job.video!));
      const seek = (job.video?.seek_ms ?? 0) / 1000;
      run.conversion = await Conversion.init({
        input,
        output: run.output,
        video: (track) => (track === videoTrack ? video : { discard: true }),
        audio: (track) => (track === audioTrack ? audioOptions(job.audio!) : { discard: true }),
        // Reading from a later point keeps the planned length.
        trim: seek > 0 ? { start: seek, end: job.duration_ms ? seek + job.duration_ms / 1000 : undefined } : undefined,
        tags: {},
        showWarnings: false,
      });
      const lost = run.conversion.discardedTracks.find(({ track }) => track === videoTrack || track === audioTrack);
      if (lost) throw new Error(discardReason(lost, job));
      if (!run.conversion.isValid) throw new Error("Nothing in this file can be written as asked.");
      options.signal?.throwIfAborted();
      run.conversion.onProgress = progress(options);
      await run.conversion.execute();
    });
  } finally {
    input.dispose();
  }
}

/** A clip that holds one picture for the job's length, with the file's sound if asked. */
async function hold(blob: Blob, job: Job, options: EncodeOptions<Blob>) {
  const video = job.video!;
  const rate = video.frame_rate || 30;
  const count = Math.max(1, Math.round((job.duration_ms / 1000) * rate));
  const source = await picture(blob, video);
  const canvas = await draw(source, ...fit(source.width, source.height, video)).finally(() => source.close());
  const input = job.audio ? open(blob) : undefined;
  try {
    return await guarded(container(job.container)!, options, async (run) => {
      let audioTrack: InputAudioTrack | undefined;
      if (input && job.audio) {
        if (await imageOf(blob)) throw new Error("A picture has no sound to add.");
        audioTrack = pick(await tracksOf(input), job.audio.stream, "audio");
        // Composable: this conversion only drives the sound; the picture is added below.
        run.conversion = await Conversion.init({
          input,
          output: run.output,
          composable: true,
          video: { discard: true },
          audio: (track) => (track === audioTrack ? audioOptions(job.audio!) : { discard: true }),
          trim: job.duration_ms ? { end: job.duration_ms / 1000 } : undefined,
          showWarnings: false,
        });
        const lost = run.conversion.discardedTracks.find(({ track }) => track === audioTrack);
        if (lost) throw new Error(discardReason(lost, job));
      }
      const frames = new CanvasSource(canvas, {
        codec: videoCodec(video.codec)!,
        quality: quality(video.bit_rate, video.quality) ?? QUALITY_HIGH,
      });
      run.output.addVideoTrack(frames, { frameRate: rate });
      await run.output.start();
      const report = progress(options);
      const pictures = async () => {
        for (let i = 0; i < count; i++) {
          options.signal?.throwIfAborted();
          await frames.add(i / rate, 1 / rate);
          report((i + 1) / count);
        }
        frames.close();
      };
      await Promise.all([pictures(), run.conversion?.execute()]);
      await run.output.finalize();
    });
  } finally {
    input?.dispose();
  }
}
