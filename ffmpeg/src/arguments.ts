import type { Audio, Job, Samples, Video } from "../../media/coding.ts";
import { codecs, containers, isPictureContainer } from "./vocabulary.ts";

// Bound allocations while decoding. A single high-resolution photo can
// otherwise allocate a full set of frame buffers per CPU thread.
export const MAX_PIXELS = 64_000_000;
export const localInput = [
  "-protocol_whitelist",
  "file",
  "-threads",
  "1",
  "-max_pixels",
  String(MAX_PIXELS),
  "-max_alloc",
  String(MAX_PIXELS * 4),
];

/** Encode the job in two passes: a video bit rate that must meet a size limit. */
export function twoPass(job: Job) {
  return Boolean(job.size_limit && job.video && !job.video.still && job.video.bit_rate);
}

function encoderFor(codec: string, still: boolean) {
  const entry = codecs[codec];
  if (!entry) throw new Error(`Unknown codec “${codec}”.`);
  return still ? (entry.still ?? entry.encoder) : entry.encoder;
}

// Pictures follow a percentage quality. Each encoder has its own scale,
// and some run in the opposite direction.
function pictureOptions(job: Job, video: Video, animated: boolean) {
  const { codec, quality } = video;
  const args: string[] = [];
  if (codec === "jpeg") {
    args.push("-q:v", String(Math.max(2, Math.floor((3250 - quality * 32) / 100))), "-pix_fmt", "yuvj444p");
  } else if (codec === "webp") {
    args.push("-quality", String(quality));
  } else if (codec === "av1") {
    args.push("-cpu-used", animated ? "7" : "6");
    if (video.still) args.push("-still-picture", "1");
    args.push("-crf", String(Math.floor((6350 - quality * 55) / 100)));
  } else if (codec === "jpegxl") {
    args.push("-distance", quality >= 95 ? "0" : quality >= 82 ? "1" : "3", "-effort", "5");
  } else if (codec === "hevc") {
    // Chroma subsampling would round odd-sized photos to even dimensions.
    const odd = video.width % 2 || video.height % 2;
    args.push("-pix_fmt", odd ? "yuv444p" : "yuv420p", "-preset", "fast");
    args.push("-crf", String(Math.floor((5100 - quality * 43) / 100)));
    args.push("-x265-params", "pools=none:frame-threads=1:log-level=error", "-tag:v", "hvc1");
  } else if (job.container === "psd" || job.container === "ico") {
    args.push("-pix_fmt", "rgba");
  }
  if (animated && video.repeat) args.push(job.container === "apng" ? "-plays" : "-loop", "0");
  return args;
}

function movieOptions(video: Video) {
  const args: string[] = [];
  if (video.bit_rate) args.push("-pix_fmt", "yuv420p", "-b:v", String(video.bit_rate));
  switch (video.codec) {
    case "h264":
      args.push("-preset", "veryfast");
      break;
    case "hevc":
      args.push("-preset", "fast", "-x265-params", "pools=none:frame-threads=1:log-level=error", "-tag:v", "hvc1");
      break;
    case "av1":
      args.push("-cpu-used", "7");
      break;
    case "vp9":
      args.push("-cpu-used", "4", "-row-mt", "1");
      break;
    case "prores":
      // ProRes 422 HQ.
      args.push("-profile:v", "3", "-pix_fmt", "yuv422p10le");
      break;
  }
  if (video.frame_rate && video.picture === "stream") args.push("-r", String(video.frame_rate));
  return args;
}

function audioOptions(audio: Audio) {
  const args = ["-c:a", encoderFor(audio.codec, false)];
  // FFmpeg's DTS encoder is marked experimental.
  if (audio.codec === "dts") args.push("-strict", "-2");
  if (audio.sample_rate) args.push("-ar", String(audio.sample_rate));
  if (audio.bit_rate) args.push("-b:a", String(audio.bit_rate));
  if (audio.channels) args.push("-ac", String(audio.channels));
  return args;
}

const hex = (color: number) => "0x" + color.toString(16).padStart(6, "0");

function videoArguments(job: Job, video: Video) {
  const picture = isPictureContainer(job.container);
  const animated = picture && !video.still;
  const encoder = ["-c:v", encoderFor(video.codec, video.still)];
  if (video.still) encoder.push("-frames:v", "1");
  const options = picture ? pictureOptions(job, video, animated) : movieOptions(video);
  if (video.picture === "waveform") {
    const rate = video.frame_rate || 30;
    const colors = video.colors.length ? `:colors=${video.colors.map(hex).join("|")}` : "";
    return [
      "-filter_complex_threads",
      "1",
      "-filter_complex",
      `[0:${video.stream}]showwaves=s=${video.width}x${video.height}:mode=cline:rate=${rate}${colors}:scale=sqrt:draw=full,setsar=1[v]`,
      "-map",
      "[v]",
      ...encoder,
      ...options,
      "-threads:v",
      "1",
    ];
  }
  const filters = [];
  if (video.frame) filters.push(`select=eq(n\\,${video.frame})`);
  if (video.max_frame_rate) filters.push(`fps=${video.max_frame_rate}`);
  filters.push(`scale=${video.width}:${video.height}:flags=lanczos`, "setsar=1");
  if (animated && job.container === "gif") {
    // A per-frame palette keeps memory bounded even for long recordings.
    filters.push(
      "split[pixels][colors];[colors]palettegen=stats_mode=single[pal];[pixels][pal]paletteuse=new=1:dither=bayer:bayer_scale=3",
    );
  }
  if (video.picture === "still") {
    const seconds = String(job.duration_ms / 1000);
    filters.push(`tpad=stop_mode=clone:stop_duration=${seconds}`, `fps=${video.frame_rate || 30}`, `trim=duration=${seconds}`);
  }
  return ["-map", `0:${video.stream}`, ...encoder, ...options, "-threads:v", "1", "-vf", filters.join(",")];
}

/**
 * The command for one job. `pass` is 0 for a single pass, or 1 and 2. Paths
 * and stream numbers are separate arguments, never parsed as command syntax.
 */
export function encodeArguments(input: string, job: Job, output: string, pass: 0 | 1 | 2 = 0, passLog = "") {
  const container = containers[job.container];
  if (!container) throw new Error(`Unknown container “${job.container}”.`);
  const args = [
    "-hide_banner",
    "-nostdin",
    "-v",
    "error",
    "-xerror",
    "-n",
    "-progress",
    "pipe:1",
    "-nostats",
    "-filter_threads",
    "1",
    ...localInput,
    ...(job.video?.seek_ms ? ["-ss", String(job.video.seek_ms / 1000)] : []),
    "-i",
    input,
    "-map_metadata",
    "-1",
    "-map_chapters",
    "-1",
  ];
  if (job.subtitle) args.push("-map", `0:${job.subtitle.stream}`, "-c:s", encoderFor(job.subtitle.codec, false));
  if (job.video) args.push(...videoArguments(job, job.video));
  if (pass) args.push("-pass", String(pass), "-passlogfile", passLog);
  if (pass === 1) return [...args, "-an", "-f", "null", "-"];
  if (job.audio) args.push("-map", `0:${job.audio.stream}`, ...audioOptions(job.audio));
  return [...args, ...(container.options ?? []), output];
}

/** Gray samples of one video stream, as raw bytes on standard output. */
export function frameArguments(input: string, stream: number, width: number, height: number, count: number, every: number, seekMs: number) {
  const filters = every > 1 ? [`select=not(mod(n\\,${every}))`] : [];
  filters.push(`scale=${width}:${height}:flags=area`, "format=gray");
  return [
    "-hide_banner",
    "-nostdin",
    "-v",
    "error",
    "-filter_threads",
    "1",
    ...localInput,
    ...(seekMs ? ["-ss", String(seekMs / 1000)] : []),
    "-i",
    input,
    "-map",
    `0:${stream}`,
    "-vf",
    filters.join(","),
    "-fps_mode",
    "passthrough",
    "-frames:v",
    String(count),
    "-threads:v",
    "1",
    "-f",
    "rawvideo",
    "pipe:1",
  ];
}

/** One sound stream as interleaved 32-bit float samples on standard output. */
export function sampleArguments(input: string, { stream, sample_rate, channels }: Samples) {
  return [
    "-hide_banner",
    "-nostdin",
    "-v",
    "error",
    "-xerror",
    ...localInput,
    "-i",
    input,
    "-map",
    `0:${stream}`,
    "-ac",
    String(channels),
    "-ar",
    String(sample_rate),
    "-f",
    "f32le",
    "pipe:1",
  ];
}
