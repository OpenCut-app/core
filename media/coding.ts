export type Stream = "video" | "image" | "audio" | "subtitle";

export type Picture = "stream" | "still" | "waveform";

export interface Support {
  container: string;
  video: string[];
  image: string[];
  audio: string[];
  subtitle: string[];
}

export interface Capabilities {
  read: Support[];
  write: Support[];
  pictures: Picture[];
}

export interface Video {
  codec: string;
  stream: number;
  picture: Picture;
  still: boolean;
  width: number;
  height: number;
  frame_rate: number;
  max_frame_rate: number;
  bit_rate: number;
  quality: number;
  repeat: boolean;
  seek_ms: number;
  frame: number;
  colors: number[];
}

export interface Audio {
  codec: string;
  stream: number;
  bit_rate: number;
  sample_rate: number;
  channels: number;
}

export interface Subtitle {
  codec: string;
  stream: number;
}

export interface Job {
  container: string;
  video: Video | null;
  audio: Audio | null;
  subtitle: Subtitle | null;
  duration_ms: number;
  size_limit: number;
}

export interface Frames {
  stream: number;
  width: number;
  height: number;
  count: number;
  every: number;
  seek_ms: number;
}

export interface Samples {
  stream: number;
  sample_rate: number;
  channels: number;
}

export interface VideoTrack {
  index: number;
  codec: string;
  width: number;
  height: number;
  frame_rate_n: number;
  frame_rate_d: number;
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
  progress?: (fraction: number) => void;
  refine?: (oversizedFileBytes: number) => Job | undefined;
  target?: File;
}

export interface MediaBackend<File> {
  readonly capabilities: Capabilities;
  probe(file: File, signal?: AbortSignal): Promise<Info>;
  encode(file: File, job: Job, options?: EncodeOptions<File>): Promise<File>;
  frames(file: File, request: Frames, signal?: AbortSignal): Promise<Uint8Array[]>;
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
