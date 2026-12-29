// The TypeScript face of `media.coding` (coding/*.blood). Field names and
// shapes are the JSON the Blood types read and write; keep both in step.
// Containers and codecs use the vocabulary in README.md, never a backend's.

/** A still picture is one image, not a timed video stream. */
export type Stream = "video" | "image" | "audio" | "subtitle";

/** Where the pictures of a written video stream come from. */
export type Picture = "stream" | "still" | "waveform";

/** One container and the codecs a backend handles in it, in one direction. */
export interface Support {
  container: string;
  video: string[];
  image: string[];
  audio: string[];
  subtitle: string[];
}

/** What a backend reports it can read and write. */
export interface Capabilities {
  read: Support[];
  write: Support[];
  pictures: Picture[];
}

export interface Video {
  codec: string;
  /** The input stream to read: its pictures, or its sound for a waveform. */
  stream: number;
  picture: Picture;
  /** Write one picture rather than a timed stream. */
  still: boolean;
  /** Zero keeps the input's size. */
  width: number;
  height: number;
  /** A fixed output rate in frames per second, or zero. */
  frame_rate: number;
  /** The highest rate to keep, or zero. */
  max_frame_rate: number;
  /** Bits per second, or zero: a lossy codec then follows `quality`. */
  bit_rate: number;
  /** Perceptual quality, 0 to 100, for a lossy codec without a bit rate. */
  quality: number;
  /** An animation repeats forever. */
  repeat: boolean;
  /** Where reading starts, and which decoded picture after it a still keeps. */
  seek_ms: number;
  frame: number;
  /** RGB colors (0xRRGGBB) for drawn pictures, such as a waveform. */
  colors: number[];
}

export interface Audio {
  codec: string;
  stream: number;
  /** Bits per second, or zero for a lossless or fixed-rate codec. */
  bit_rate: number;
  /** Zero keeps the input's rate and channel count. */
  sample_rate: number;
  channels: number;
}

export interface Subtitle {
  codec: string;
  stream: number;
}

/** One output file in one container. Metadata and chapters are not copied. */
export interface Job {
  container: string;
  video: Video | null;
  audio: Audio | null;
  subtitle: Subtitle | null;
  /** Length of the output, for progress and for clips made from a still. */
  duration_ms: number;
  /** Bytes the whole file must fit in. The bit rates were planned for it. */
  size_limit: number;
}

/** Grayscale samples, `width × height` bytes each. */
export interface Frames {
  stream: number;
  width: number;
  height: number;
  count: number;
  every: number;
  seek_ms: number;
}

/** Decoded sound: interleaved 32-bit float samples, little-endian. */
export interface Samples {
  stream: number;
  sample_rate: number;
  channels: number;
}

export interface VideoTrack {
  index: number;
  codec: string;
  /** Displayed size, after pixel aspect and rotation. */
  width: number;
  height: number;
  frame_rate_n: number;
  frame_rate_d: number;
  /** The stream is one picture, as in a photo. */
  still: boolean;
}

export interface AudioTrack {
  index: number;
  codec: string;
  channels: number;
  sample_rate: number;
}

export interface SubtitleTrack {
  index: number;
  codec: string;
}

/** What a backend reads from a file. */
export interface Info {
  container: string;
  duration_ms: number;
  video: VideoTrack | null;
  audio: AudioTrack | null;
  subtitle: SubtitleTrack | null;
  tags: Record<string, string>;
}

export interface EncodeOptions<File> {
  signal?: AbortSignal;
  /** Fraction of the job done, from 0 to 1. */
  progress?: (fraction: number) => void;
  /**
   * Called once when the finished file is larger than `size_limit`, with its
   * size. Return a job with lower rates to encode again, or nothing to keep it.
   */
  refine?: (bytes: number) => Job | undefined;
  /** Where to write, for a backend that writes named files. */
  target?: File;
}

/**
 * Decoding and encoding on one platform. A host creates one backend, passes
 * its `capabilities` to the planner, and runs the planner's jobs on it.
 */
export interface MediaBackend<File> {
  readonly capabilities: Capabilities;
  probe(file: File, signal?: AbortSignal): Promise<Info>;
  encode(file: File, job: Job, options?: EncodeOptions<File>): Promise<File>;
  frames(file: File, request: Frames, signal?: AbortSignal): Promise<Uint8Array[]>;
  /** Sample bytes in chunks of any length, as they are decoded. */
  samples(file: File, request: Samples, signal?: AbortSignal): AsyncIterable<Uint8Array>;
}

export function support(container: string, codecs: Partial<Omit<Support, "container">> = {}): Support {
  return { container, video: [], image: [], audio: [], subtitle: [], ...codecs };
}

function listed(supports: Support[], container: string, stream: Stream, codec: string) {
  return supports.some((entry) => entry.container === container && entry[stream].includes(codec));
}

export function reads(capabilities: Capabilities, container: string, stream: Stream, codec: string) {
  return listed(capabilities.read, container, stream, codec);
}

export function writes(capabilities: Capabilities, container: string, stream: Stream, codec: string) {
  return listed(capabilities.write, container, stream, codec);
}

/** A job with every optional field at its neutral default. */
export function job(fields: Partial<Job> & Pick<Job, "container">): Job {
  return { video: null, audio: null, subtitle: null, duration_ms: 0, size_limit: 0, ...fields };
}

export function video(fields: Partial<Video> & Pick<Video, "codec">): Video {
  return {
    stream: 0,
    picture: "stream",
    still: false,
    width: 0,
    height: 0,
    frame_rate: 0,
    max_frame_rate: 0,
    bit_rate: 0,
    quality: 0,
    repeat: false,
    seek_ms: 0,
    frame: 0,
    colors: [],
    ...fields,
  };
}

export function audio(fields: Partial<Audio> & Pick<Audio, "codec">): Audio {
  return { stream: 0, bit_rate: 0, sample_rate: 0, channels: 0, ...fields };
}
