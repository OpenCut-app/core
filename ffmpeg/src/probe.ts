import { open } from "node:fs/promises";
import { extname } from "node:path";
import type { Info, VideoTrack } from "../../media/coding.ts";
import { MAX_PIXELS } from "./arguments.ts";

export interface Stream {
  index: number;
  codec_type: string;
  codec_name: string;
  width: number;
  height: number;
  avg_frame_rate: string;
  r_frame_rate: string;
  sample_aspect_ratio?: string;
  side_data_list?: { rotation?: number }[];
  disposition?: { attached_pic?: number };
  channels: number;
  sample_rate: string;
  duration?: string;
  nb_frames?: string;
}

export interface Probe {
  streams: Stream[];
  format: { format_name: string; duration?: string; tags?: Record<string, string> };
}

export const probeEntries =
  "format=format_name,duration:format_tags:stream=index,codec_type,codec_name,width,height,sample_aspect_ratio,avg_frame_rate,r_frame_rate,duration,nb_frames,channels,sample_rate:stream_disposition=attached_pic:stream_side_data=rotation";

// FFmpeg's codec names already are the media vocabulary, except these.
const codecNames: Record<string, string> = { mjpeg: "jpeg", mpeg2video: "mpeg2" };
export const codecName = (name: string) => codecNames[name] ?? name;

const pictureContainers: Record<string, string> = {
  jpeg: "jpeg",
  png: "png",
  webp: "webp",
  tiff: "tiff",
  bmp: "bmp",
  gif: "gif",
  jpegxl: "jxl",
  jpeg2000: "jp2",
  targa: "tga",
  jpegls: "jls",
  qoi: "qoi",
  exr: "exr",
  hdr: "hdr",
  dpx: "dpx",
  ppm: "ppm",
  pgm: "pgm",
  pbm: "pbm",
  pam: "pam",
  pcx: "pcx",
  sgi: "sgi",
  pfm: "pfm",
  xbm: "xbm",
  psd: "psd",
};

const families: Record<string, string> = {
  mpegts: "ts",
  matroska: "mkv",
  webvtt: "vtt",
  aac: "aac",
  asf: "asf",
};

function containerOf(probe: Probe, path: string, video?: Stream, audio?: Stream) {
  const name = probe.format.format_name;
  if (name.startsWith("mov,")) {
    const brand = (probe.format.tags?.major_brand ?? "").trim().toLowerCase();
    if (brand === "qt") return "mov";
    if (brand === "m4a" || brand === "m4b") return "m4a";
    if (brand.startsWith("3gp")) return "3gp";
    if (brand.startsWith("3g2")) return "3g2";
    if (brand === "avif" || brand === "avis") return "avif";
    if (brand === "heic" || brand === "heix" || brand === "mif1") return "heif";
    return video ? "mp4" : "m4a";
  }
  if (name.startsWith("matroska")) {
    const extension = extname(path).slice(1).toLowerCase();
    if (extension === "webm" || extension === "mka") return extension;
    return video ? "mkv" : "mka";
  }
  if (name === "image2" || name.endsWith("_pipe")) {
    const codec = codecName(video?.codec_name ?? name.replace(/_pipe$/, ""));
    return pictureContainers[codec] ?? codec;
  }
  if (name === "ogg" && audio?.codec_name === "opus" && !video) return "opus";
  return families[name] ?? name.split(",")[0];
}

async function readHeader(path: string, length: number) {
  const file = await open(path, "r");
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

// FFmpeg calls both legacy SSA and modern ASS scripts "ass".
export async function legacyScript(path: string) {
  return /^(?:ScriptType:\s*v4\.00|\[V4 Styles\])\s*$/im.test((await readHeader(path, 16384)).toString("utf8"));
}

function track(stream: Stream, still: boolean): VideoTrack {
  const rate = [stream.avg_frame_rate, stream.r_frame_rate].find((r) => /^[1-9]\d*\/[1-9]\d*$/.test(r));
  const [n, d] = rate?.split("/").map(Number) ?? [0, 1];
  const [sarX, sarY] = stream.sample_aspect_ratio?.split(":").map(Number) ?? [];
  const width = sarX && sarY ? Math.round((stream.width * sarX) / sarY) : stream.width;
  const height = stream.height;
  const rotated = stream.side_data_list?.some(({ rotation }) => Math.abs(rotation ?? 0) % 180 === 90);
  return {
    index: stream.index,
    codec: codecName(stream.codec_name),
    width: rotated ? height : width,
    height: rotated ? width : height,
    frame_rate_n: n,
    frame_rate_d: d,
    still,
  };
}

/**
 * The neutral description of a probed file. `duration` measures timed
 * pictures without a container duration, as in APNG.
 */
export async function describe(probe: Probe, path: string, duration?: () => Promise<number>): Promise<Info> {
  const { streams, format } = probe;
  const pictures = streams.filter((s) => s.codec_type === "video" && !s.disposition?.attached_pic && s.width && s.height);
  // Animated AVIF stores both a primary still and a timed track.
  const video = pictures.find((s) => Number(s.nb_frames) > 1) ?? pictures[0];
  const audio = streams.find((s) => s.codec_type === "audio" && s.channels);
  const subtitle = streams.find((s) => s.codec_type === "subtitle");
  const single = Number(video?.nb_frames) === 1;
  const still = Boolean(
    video &&
      (/^(image2|image2pipe|ico|.*_pipe)$/.test(format.format_name) ||
        (["gif", "apng"].includes(format.format_name) && single) ||
        (["av1", "hevc"].includes(video.codec_name) && single)),
  );
  const picture = video && track(video, still);
  if (picture && Math.max(picture.width * picture.height, video!.width * video!.height) > MAX_PIXELS) {
    throw new Error("The picture exceeds the 64-megapixel decoding limit.");
  }
  let seconds = [format.duration, video?.duration, audio?.duration].map(Number).find((s) => Number.isFinite(s) && s > 0);
  if (!seconds && video && !still && format.format_name === "apng" && duration) seconds = await duration();
  let subtitleCodec = subtitle && codecName(subtitle.codec_name);
  if (subtitleCodec === "ass" && !video && !audio && (await legacyScript(path))) subtitleCodec = "ssa";
  return {
    container: containerOf(probe, path, video, audio),
    duration_ms: seconds ? Math.ceil(seconds * 1000) : 0,
    video: picture ?? null,
    audio: audio
      ? { index: audio.index, codec: codecName(audio.codec_name), channels: audio.channels, sample_rate: Number(audio.sample_rate) }
      : null,
    subtitle: subtitle ? { index: subtitle.index, codec: subtitleCodec! } : null,
    tags: { ...format.tags },
  };
}
