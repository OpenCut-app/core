import {
  AdtsInputFormat,
  FlacInputFormat,
  MatroskaInputFormat,
  Mp3InputFormat,
  Mp4InputFormat,
  MpegTsInputFormat,
  OggInputFormat,
  QuickTimeInputFormat,
  WaveInputFormat,
  WebMInputFormat,
  type InputFormat,
} from "mediabunny";
import type { Info } from "../../media/coding.ts";
import { imageOf, open, tracksOf } from "./media.ts";
import { audioCodecName, rational, tags, videoCodecName, type Image } from "./names.ts";

// WebM before Matroska: it is a subclass.
const names: [abstract new (...args: never[]) => InputFormat, string][] = [
  [WebMInputFormat, "webm"],
  [MatroskaInputFormat, "mkv"],
  [QuickTimeInputFormat, "mov"],
  [Mp4InputFormat, "mp4"],
  [WaveInputFormat, "wav"],
  [OggInputFormat, "ogg"],
  [FlacInputFormat, "flac"],
  [Mp3InputFormat, "mp3"],
  [AdtsInputFormat, "aac"],
  [MpegTsInputFormat, "ts"],
];

export async function probe(blob: Blob, signal?: AbortSignal): Promise<Info> {
  signal?.throwIfAborted();
  const image = await imageOf(blob);
  const info = image ? await probeImage(blob, image) : await probeMedia(blob, signal);
  signal?.throwIfAborted();
  return info;
}

async function probeMedia(blob: Blob, signal?: AbortSignal): Promise<Info> {
  const input = open(blob);
  try {
    const tracks = await tracksOf(input);
    const format = await input.getFormat();
    // Tracks in codecs this vocabulary cannot name, such as cover art, are not reported.
    const video = await input.getPrimaryVideoTrack({ filter: async (track) => !!videoCodecName(await track.getCodec()) });
    const audio = await input.getPrimaryAudioTrack({ filter: async (track) => !!audioCodecName(await track.getCodec()) });
    const subtitle = tracks.find((track) => track.type === "subtitle");
    signal?.throwIfAborted();
    const [n, d] = video ? rational((await video.computeFrameRateMetrics()).bestGuessFrameRate) : [0, 1];
    return {
      container: names.find(([type]) => format instanceof type)?.[1] ?? "unknown",
      duration_ms: Math.ceil((await input.computeDuration()) * 1000),
      video: video && {
        index: tracks.indexOf(video),
        codec: videoCodecName(await video.getCodec())!,
        width: await video.getDisplayWidth(),
        height: await video.getDisplayHeight(),
        frame_rate_n: n,
        frame_rate_d: d,
        still: false,
      },
      audio: audio && {
        index: tracks.indexOf(audio),
        codec: audioCodecName(await audio.getCodec())!,
        channels: await audio.getNumberOfChannels(),
        sample_rate: await audio.getSampleRate(),
      },
      subtitle:
        subtitle && (await subtitle.getCodec()) === "webvtt" ? { index: tracks.indexOf(subtitle), codec: "webvtt" } : null,
      tags: tags(await input.getMetadataTags()),
    };
  } finally {
    input.dispose();
  }
}

async function probeImage(blob: Blob, image: Image): Promise<Info> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new Error(`This ${image.container.toUpperCase()} picture cannot be decoded.`);
  }
  const { width, height } = bitmap;
  bitmap.close();
  const animation = await animated(blob, image);
  const [n, d] = animation ? rational(animation.frames / (animation.duration_ms / 1000)) : [0, 1];
  return {
    container: image.container,
    duration_ms: animation?.duration_ms ?? 0,
    video: { index: 0, codec: image.codec, width, height, frame_rate_n: n, frame_rate_d: d, still: !animation },
    audio: null,
    subtitle: null,
    tags: {},
  };
}

/** The length of an animated picture, where the browser can tell. */
async function animated(blob: Blob, image: Image) {
  if (typeof ImageDecoder === "undefined" || !["gif", "webp", "avif"].includes(image.container)) return undefined;
  if (!(await ImageDecoder.isTypeSupported(image.mime))) return undefined;
  const decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type: image.mime });
  try {
    await decoder.completed;
    const track = decoder.tracks.selectedTrack;
    if (!track?.animated || track.frameCount < 2) return undefined;
    let microseconds = 0;
    for (let frameIndex = 0; frameIndex < track.frameCount; frameIndex++) {
      const { image: frame } = await decoder.decode({ frameIndex });
      microseconds += frame.duration ?? 0;
      frame.close();
    }
    return microseconds > 0 ? { frames: track.frameCount, duration_ms: Math.ceil(microseconds / 1000) } : undefined;
  } catch {
    return undefined;
  } finally {
    decoder.close();
  }
}
