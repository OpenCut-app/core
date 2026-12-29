// What this backend reports, assembled from questions put to the platform.
// The questions are injected so tests can answer them without a browser.
import type { MediaCodec } from "mediabunny";
import { support, type Capabilities, type Support } from "../../media/coding.ts";
import { audioCodecName, containers, images, isAudioCodec, isPcm, isVideoCodec, videoCodecName, type Format } from "./names.ts";

export interface Platform {
  /** The codecs Mediabunny can store in a format. */
  codecs(format: Format): MediaCodec[];
  canEncode(codec: MediaCodec): Promise<boolean>;
  canDecode(codec: MediaCodec): Promise<boolean>;
  readsImage(mime: string): Promise<boolean>;
  writesImage(mime: string): Promise<boolean>;
}

/** Memoize a codec question: every container asks it again. */
function once(ask: (codec: MediaCodec) => Promise<boolean>) {
  const answers = new Map<MediaCodec, Promise<boolean>>();
  return (codec: MediaCodec) => {
    if (!answers.has(codec)) answers.set(codec, ask(codec).catch(() => false));
    return answers.get(codec)!;
  };
}

async function filter<T>(values: T[], keep: (value: T) => Promise<boolean>) {
  const kept = await Promise.all(values.map(keep));
  return values.filter((_, i) => kept[i]);
}

const empty = (entry: Support) => !entry.video.length && !entry.image.length && !entry.audio.length && !entry.subtitle.length;

export async function assemble(platform: Platform): Promise<Capabilities> {
  // PCM is written and read by Mediabunny itself, never by the browser.
  const encodes = once((codec) => (isPcm(codec) ? Promise.resolve(true) : platform.canEncode(codec)));
  const decodes = once((codec) => (isPcm(codec) ? Promise.resolve(true) : platform.canDecode(codec)));

  // Mediabunny's demuxers read the codecs its muxers write, so one list serves both directions.
  const media = (usable: (codec: MediaCodec) => Promise<boolean>) =>
    Promise.all(
      containers.map(async (entry) => {
        const codecs = platform.codecs(entry.format);
        const video = entry.audioOnly ? [] : codecs.filter(isVideoCodec);
        const audio = codecs.filter(isAudioCodec).filter((codec) => !entry.only || entry.only.includes(codec));
        return support(entry.container, {
          video: (await filter(video, usable)).map((codec) => videoCodecName(codec)!),
          audio: (await filter(audio, usable)).map((codec) => audioCodecName(codec)!),
        });
      }),
    );

  const stills = (usable: (mime: string) => Promise<boolean>) =>
    filter(images, (entry) => usable(entry.mime).catch(() => false)).then((kept) =>
      kept.map((entry) => support(entry.container, { image: [entry.codec] })),
    );

  const [readMedia, writeMedia, readImages, writeImages] = await Promise.all([
    media(decodes),
    media(encodes),
    stills(platform.readsImage),
    stills(platform.writesImage),
  ]);
  return {
    read: [...readMedia, ...readImages].filter((entry) => !empty(entry)),
    write: [...writeMedia, ...writeImages].filter((entry) => !empty(entry)),
    pictures: ["stream", "still"],
  };
}
