import assert from "node:assert/strict";
import { test } from "node:test";
import type { MediaCodec } from "mediabunny";
import { reads, writes } from "../../media/coding.ts";
import { assemble, type Platform } from "../src/capabilities.ts";
import type { Format } from "../src/names.ts";

// A browser that encodes VP9 and Opus only, decodes H.264, VP9, AAC and Opus,
// reads PNG and JPEG and writes PNG.
const codecs: Record<Format, MediaCodec[]> = {
  mp4: ["avc", "vp9", "aac", "opus", "pcm-s16"],
  mov: ["avc", "aac"],
  mkv: ["avc", "vp9", "aac", "opus"],
  webm: ["vp9", "opus"],
  ogg: ["opus", "vorbis"],
  wav: ["pcm-s16", "pcm-f32", "ulaw"],
  mp3: ["mp3"],
  adts: ["aac"],
  flac: ["flac"],
  ts: ["avc", "aac"],
};
const asked: MediaCodec[] = [];
const fake: Platform = {
  codecs: (format) => codecs[format],
  canEncode: async (codec) => (asked.push(codec), codec === "vp9" || codec === "opus"),
  canDecode: async (codec) => ["avc", "vp9", "aac", "opus"].includes(codec),
  readsImage: async (mime) => mime === "image/png" || mime === "image/jpeg",
  writesImage: async (mime) => {
    if (mime === "image/avif") throw new Error("no canvas");
    return mime === "image/png";
  },
};

test("capabilities list what the format holds and the browser handles", async () => {
  const caps = await assemble(fake);
  assert.ok(writes(caps, "webm", "video", "vp9"));
  assert.ok(writes(caps, "webm", "audio", "opus"));
  assert.ok(!writes(caps, "mp4", "video", "h264"));
  assert.ok(writes(caps, "mp4", "audio", "pcm_s16le"), "PCM is always written");
  assert.ok(writes(caps, "wav", "audio", "pcm_mulaw"));
  assert.ok(writes(caps, "opus", "audio", "opus"));
  assert.ok(!writes(caps, "opus", "audio", "vorbis"));
  assert.ok(!caps.write.some((entry) => entry.container === "mp3"), "a container with nothing to write is left out");
  assert.ok(writes(caps, "png", "image", "png"));
  assert.ok(!writes(caps, "avif", "image", "av1"), "a failing question counts as no");

  assert.ok(reads(caps, "mp4", "video", "h264"));
  assert.ok(reads(caps, "m4a", "audio", "aac"));
  assert.ok(!reads(caps, "m4a", "video", "h264"), "m4a holds sound only");
  assert.ok(reads(caps, "wav", "audio", "pcm_s16le"));
  assert.ok(!reads(caps, "mp3", "audio", "mp3"));
  assert.ok(reads(caps, "jpeg", "image", "jpeg"));
  assert.ok(!reads(caps, "gif", "image", "gif"));
  assert.deepEqual(caps.pictures, ["stream", "still"]);
});

test("each codec is asked about once", async () => {
  asked.length = 0;
  await assemble(fake);
  assert.equal(asked.length, new Set(asked).size);
  assert.ok(!asked.some((codec) => codec.startsWith("pcm-")), "PCM is not asked about");
});
