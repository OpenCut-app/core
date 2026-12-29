// Opening files and finding their streams.
import {
  ADTS,
  BlobSource,
  FLAC,
  Input,
  MATROSKA,
  MP3,
  MP4,
  MPEG_TS,
  OGG,
  QTFF,
  WAVE,
  WEBM,
  type InputAudioTrack,
  type InputTrack,
  type InputVideoTrack,
} from "mediabunny";
import { sniffImage } from "./names.ts";

const formats = [MP4, QTFF, MATROSKA, WEBM, WAVE, OGG, FLAC, MP3, ADTS, MPEG_TS];

export const open = (blob: Blob) => new Input({ source: new BlobSource(blob), formats });

/** The image format of a file, judged by its bytes rather than its type. */
export const imageOf = async (blob: Blob) => sniffImage(new Uint8Array(await blob.slice(0, 64).arrayBuffer()));

export async function tracksOf(input: Input) {
  if (!(await input.canRead())) throw new Error("This file's format is not supported.");
  return input.getTracks();
}

export function pick(tracks: InputTrack[], index: number, kind: "video"): InputVideoTrack;
export function pick(tracks: InputTrack[], index: number, kind: "audio"): InputAudioTrack;
export function pick(tracks: InputTrack[], index: number, kind: "video" | "audio") {
  const track = tracks[index];
  if (!track || track.type !== kind) throw new Error(`The file has no ${kind} stream number ${index}.`);
  return track;
}

