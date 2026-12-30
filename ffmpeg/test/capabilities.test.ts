import assert from "node:assert/strict";
import test from "node:test";
import { reads, writes } from "../../media/coding.ts";
import { capabilitiesOf, codecNames, formatNames } from "../src/capabilities.ts";

test("only installed encoders are reported, per container and stream", () => {
  const caps = capabilitiesOf({ encoders: new Set(["libx264", "aac", "libwebp_anim", "png"]) });
  assert.ok(writes(caps, "mp4", "video", "h264") && writes(caps, "mp4", "audio", "aac"));
  assert.ok(writes(caps, "mkv", "video", "h264") && !writes(caps, "mp4", "video", "hevc"));
  assert.ok(!caps.write.some((entry) => entry.container === "webm"));
  assert.ok(writes(caps, "png", "image", "png") && writes(caps, "ico", "image", "png") && !writes(caps, "png", "video", "png"));
  assert.deepEqual(caps.pictures, ["stream", "still", "waveform"]);
  assert.equal(capabilitiesOf({ encoders: new Set() }).write.length, 0);
});

test("an animated WebP needs its own encoder and a still needs the other one", () => {
  const caps = capabilitiesOf({ encoders: new Set(["libx264", "aac", "libwebp_anim", "png"]) });
  assert.ok(writes(caps, "webp", "video", "webp") && !writes(caps, "webp", "image", "webp"));
});

test("a missing muxer or decoder hides that container in that direction", () => {
  const build = {
    encoders: new Set(["libx264", "aac"]),
    decoders: new Set(["h264"]),
    muxers: new Set(["matroska"]),
    demuxers: new Set(["mov", "matroska"]),
  };
  const caps = capabilitiesOf(build);
  assert.ok(writes(caps, "mkv", "video", "h264") && !writes(caps, "mp4", "video", "h264"));
  assert.ok(reads(caps, "mp4", "video", "h264") && !reads(caps, "mp4", "audio", "aac"));
  assert.ok(!reads(caps, "avi", "video", "h264"));
  const pictures = capabilitiesOf({ encoders: new Set(), decoders: new Set(["png"]) });
  assert.ok(reads(pictures, "png", "image", "png") && reads(pictures, "png", "video", "png"));
});

test("listings from old and new FFmpeg builds parse to names", () => {
  const encoders = ` V....D = Video\n ------\n V....D libx264              libx264 H.264\n A....D aac                  AAC\n S..... subrip               SubRip subtitle\n V....D libaom-av1           AV1`;
  assert.deepEqual([...codecNames(encoders)], ["libx264", "aac", "subrip", "libaom-av1"]);
  const v6 = `File formats:\n D. = Demuxing supported\n .E = Muxing supported\n --\n  E 3g2             3GP2\n D  aac             raw ADTS AAC\n DE matroska,webm   Matroska / WebM\n D  mov,mp4,m4a,3gp,3g2,mj2 QuickTime / MOV\n`;
  const v8 = `Formats:\n D.. = Demuxing supported\n .E. = Muxing supported\n ..d = Is a device\n ---\n  E  3g2             3GP2\n D   aac             raw ADTS AAC\n DE  matroska,webm   Matroska / WebM\n D d dshow           DirectShow capture\n`;
  for (const listing of [v6, v8]) {
    const names = formatNames(listing);
    for (const name of ["3g2", "aac", "matroska", "webm"]) assert.ok(names.has(name), name);
    assert.ok(!names.has("Demuxing") && !names.has("D.."));
  }
  assert.ok(formatNames(v6).has("mov") && formatNames(v8).has("dshow"));
});
