// Translation between Mediabunny's names and the neutral vocabulary of
// media/coding.ts. Nothing here touches the browser, so it runs in Node tests.
import type { AudioCodec, MediaCodec, MetadataTags, VideoCodec } from "mediabunny";

const video: [VideoCodec, string][] = [
  ["avc", "h264"],
  ["hevc", "hevc"],
  ["vp8", "vp8"],
  ["vp9", "vp9"],
  ["av1", "av1"],
  ["prores", "prores"],
];

const audio: [AudioCodec, string][] = [
  ["aac", "aac"],
  ["opus", "opus"],
  ["mp3", "mp3"],
  ["vorbis", "vorbis"],
  ["flac", "flac"],
  ["ac3", "ac3"],
  ["eac3", "eac3"],
  ["dts", "dts"],
  ["truehd", "truehd"],
  ["pcm-s16", "pcm_s16le"],
  ["pcm-s16be", "pcm_s16be"],
  ["pcm-s24", "pcm_s24le"],
  ["pcm-s24be", "pcm_s24be"],
  ["pcm-s32", "pcm_s32le"],
  ["pcm-s32be", "pcm_s32be"],
  ["pcm-f32", "pcm_f32le"],
  ["pcm-f32be", "pcm_f32be"],
  ["pcm-f64", "pcm_f64le"],
  ["pcm-f64be", "pcm_f64be"],
  ["pcm-u8", "pcm_u8"],
  ["pcm-s8", "pcm_s8"],
  ["ulaw", "pcm_mulaw"],
  ["alaw", "pcm_alaw"],
];

const nameOf = <T>(pairs: [T, string][], codec: T | null) => pairs.find(([own]) => own === codec)?.[1];
const ownOf = <T>(pairs: [T, string][], name: string) => pairs.find(([, neutral]) => neutral === name)?.[0];

export const videoCodecName = (codec: VideoCodec | null) => nameOf(video, codec);
export const audioCodecName = (codec: AudioCodec | null) => nameOf(audio, codec);
export const videoCodec = (name: string) => ownOf(video, name);
export const audioCodec = (name: string) => ownOf(audio, name);

export const isVideoCodec = (codec: MediaCodec): codec is VideoCodec => video.some(([own]) => own === codec);
export const isAudioCodec = (codec: MediaCodec): codec is AudioCodec => audio.some(([own]) => own === codec);
export const isPcm = (codec: MediaCodec) => codec.startsWith("pcm-") || codec === "ulaw" || codec === "alaw";

/** The Mediabunny formats this adapter writes and reads. */
export type Format = "mp4" | "mov" | "mkv" | "webm" | "ogg" | "wav" | "mp3" | "adts" | "flac" | "ts";

export interface Container {
  container: string;
  format: Format;
  /** MIME type of a file with a picture, and of one with sound only. */
  mime: string;
  audioMime: string;
  /** The container holds no pictures, as an `.m4a` is an MP4 with sound only. */
  audioOnly?: boolean;
  /** The only audio codecs it may hold. */
  only?: AudioCodec[];
}

const media = (container: string, format: Format, mime: string, audioMime = mime, extra: Partial<Container> = {}): Container => ({
  container,
  format,
  mime,
  audioMime,
  ...extra,
});

export const containers: Container[] = [
  media("mp4", "mp4", "video/mp4", "audio/mp4"),
  media("m4a", "mp4", "audio/mp4", "audio/mp4", { audioOnly: true }),
  media("mov", "mov", "video/quicktime"),
  media("mkv", "mkv", "video/x-matroska", "audio/x-matroska"),
  media("mka", "mkv", "audio/x-matroska", "audio/x-matroska", { audioOnly: true }),
  media("webm", "webm", "video/webm", "audio/webm"),
  media("ogg", "ogg", "audio/ogg"),
  media("opus", "ogg", "audio/ogg", "audio/ogg", { only: ["opus"] }),
  media("wav", "wav", "audio/wav"),
  media("mp3", "mp3", "audio/mpeg"),
  media("aac", "adts", "audio/aac"),
  media("flac", "flac", "audio/flac"),
  media("ts", "ts", "video/mp2t"),
];

export const container = (name: string) => containers.find((entry) => entry.container === name);

export interface Image {
  container: string;
  codec: string;
  mime: string;
}

export const images: Image[] = [
  { container: "png", codec: "png", mime: "image/png" },
  { container: "jpeg", codec: "jpeg", mime: "image/jpeg" },
  { container: "webp", codec: "webp", mime: "image/webp" },
  { container: "gif", codec: "gif", mime: "image/gif" },
  { container: "avif", codec: "av1", mime: "image/avif" },
  { container: "bmp", codec: "bmp", mime: "image/bmp" },
];

export const image = (name: string) => images.find((entry) => entry.container === name);

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

/** The image format of a file, from its first bytes. */
export function sniffImage(bytes: Uint8Array): Image | undefined {
  const at = (start: number, ...values: number[]) => values.every((value, i) => bytes[start + i] === value);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return image("png");
  if (at(0, 0xff, 0xd8, 0xff)) return image("jpeg");
  if (ascii(bytes, 0, 4) === "GIF8") return image("gif");
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return image("webp");
  if (ascii(bytes, 0, 2) === "BM" && bytes.length >= 26) return image("bmp");
  if (ascii(bytes, 4, 4) === "ftyp") {
    // An ISO file is AVIF when its major or a compatible brand says so.
    const size = Math.min(bytes.length, new DataView(bytes.buffer, bytes.byteOffset).getUint32(0));
    const brands = [ascii(bytes, 8, 4)];
    for (let offset = 16; offset + 4 <= size; offset += 4) brands.push(ascii(bytes, offset, 4));
    if (brands.includes("avif") || brands.includes("avis")) return image("avif");
  }
  return undefined;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** A frame rate as a fraction of integers: 30 → 30/1, 29.97 → 30000/1001. */
export function rational(rate: number): [number, number] {
  if (!Number.isFinite(rate) || rate <= 0) return [0, 1];
  const whole = Math.round(rate);
  if (Math.abs(rate - whole) < 0.005) return [whole, 1];
  const ntsc = Math.round(rate * 1.001);
  if (Math.abs(rate - ntsc / 1.001) < 0.005) return [ntsc * 1000, 1001];
  const n = Math.round(rate * 1000);
  const divisor = gcd(n, 1000);
  return [n / divisor, 1000 / divisor];
}

/** Descriptive tags as plain strings; pictures and raw tags are left out. */
export function tags(input: MetadataTags): Record<string, string> {
  const out: Record<string, string> = {};
  const put = (key: string, value: string | number | Date | null | undefined) => {
    if (value === undefined || value === null || value === "") return;
    out[key] = value instanceof Date ? value.toISOString() : String(value);
  };
  put("title", input.title);
  put("artist", input.artist);
  put("album", input.album);
  put("album_artist", input.albumArtist);
  put("genre", input.genre);
  put("date", input.date);
  put("comment", input.comment);
  put("description", input.description);
  put("track", input.trackNumber);
  put("disc", input.discNumber);
  return out;
}
