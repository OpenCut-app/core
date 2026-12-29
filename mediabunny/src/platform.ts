// The browser's answers to the capability questions, and Mediabunny's formats.
import {
  AdtsOutputFormat,
  canDecode,
  canEncode,
  FlacOutputFormat,
  MkvOutputFormat,
  MovOutputFormat,
  Mp3OutputFormat,
  Mp4OutputFormat,
  MpegTsOutputFormat,
  OggOutputFormat,
  WavOutputFormat,
  WebMOutputFormat,
  type OutputFormat,
} from "mediabunny";
import type { Platform } from "./capabilities.ts";
import type { Format } from "./names.ts";

export function outputFormat(format: Format): OutputFormat {
  switch (format) {
    case "mp4":
      return new Mp4OutputFormat({ fastStart: "in-memory" });
    case "mov":
      return new MovOutputFormat({ fastStart: "in-memory" });
    case "mkv":
      return new MkvOutputFormat();
    case "webm":
      return new WebMOutputFormat();
    case "ogg":
      return new OggOutputFormat();
    case "wav":
      return new WavOutputFormat();
    case "mp3":
      return new Mp3OutputFormat();
    case "adts":
      return new AdtsOutputFormat();
    case "flac":
      return new FlacOutputFormat();
    case "ts":
      return new MpegTsOutputFormat();
  }
}

/** One-pixel pictures, for browsers without `ImageDecoder` to try decoding. */
export const samples: Record<string, string> = {
  "image/png":
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWJqaGj4DwAAAP//C4xaGgAAAAZJREFUAwAFjgKCW5ctWAAAAABJRU5ErkJggg==",
  "image/jpeg":
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAFA3PEY8MlBGQUZaVVBfeMiCeG5uePWvuZHI////////////////////////////////////////////////////2wBDAVVaWnhpeOuCguv/////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AAA//2Q==",
  "image/webp": "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA",
  "image/gif": "R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==",
  "image/bmp": "Qk06AAAAAAAAADYAAAAoAAAAAQAAAAEAAAABABgAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAgICAAA==",
};

export async function decodesSample(mime: string) {
  const sample = samples[mime];
  if (!sample) return false;
  const bytes = Uint8Array.from(atob(sample), (char) => char.charCodeAt(0));
  try {
    (await createImageBitmap(new Blob([bytes], { type: mime }))).close();
    return true;
  } catch {
    return false;
  }
}

export const browser: Platform = {
  codecs: (format) => outputFormat(format).getSupportedCodecs(),
  canEncode,
  canDecode,
  readsImage: async (mime) =>
    typeof ImageDecoder === "undefined" ? decodesSample(mime) : ImageDecoder.isTypeSupported(mime),
  // A canvas that cannot write a type quietly writes PNG instead.
  writesImage: async (mime) => {
    const canvas = new OffscreenCanvas(1, 1);
    canvas.getContext("2d")!.fillRect(0, 0, 1, 1);
    return (await canvas.convertToBlob({ type: mime })).type === mime;
  },
};
