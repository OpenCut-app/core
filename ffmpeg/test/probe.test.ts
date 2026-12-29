import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { describe, type Probe, type Stream } from "../src/probe.ts";

const stream = (fields: Partial<Stream>): Stream => ({
  index: 0,
  codec_type: "video",
  codec_name: "h264",
  width: 0,
  height: 0,
  avg_frame_rate: "0/0",
  r_frame_rate: "0/0",
  channels: 0,
  sample_rate: "0",
  ...fields,
});

test("display size, frame rate, codecs and container use media vocabulary", async () => {
  const probe: Probe = {
    format: { format_name: "mov,mp4,m4a,3gp,3g2,mj2", duration: "2.0001", tags: { major_brand: "qt  " } },
    streams: [
      stream({ codec_name: "mjpeg", width: 300, height: 300, disposition: { attached_pic: 1 } }),
      stream({ index: 1, width: 1440, height: 1080, sample_aspect_ratio: "4:3", avg_frame_rate: "30000/1001", side_data_list: [{ rotation: -90 }] }),
      stream({ index: 2, codec_type: "audio", codec_name: "pcm_s16le", channels: 2, sample_rate: "48000" }),
    ],
  };
  const info = await describe(probe, "clip.mov");
  assert.equal(info.container, "mov");
  assert.equal(info.duration_ms, 2001);
  assert.deepEqual(info.video, { index: 1, codec: "h264", width: 1080, height: 1920, frame_rate_n: 30000, frame_rate_d: 1001, still: false });
  assert.deepEqual(info.audio, { index: 2, codec: "pcm_s16le", channels: 2, sample_rate: 48000 });
  assert.equal(info.tags.major_brand, "qt  ");
});

test("photos are stills, including one-frame HEIF and GIF, and pictures are bounded", async () => {
  const photo = await describe({ format: { format_name: "png_pipe" }, streams: [stream({ codec_name: "png", width: 8, height: 8 })] }, "a.png");
  assert.equal(photo.container, "png");
  assert.ok(photo.video?.still);
  const jpeg = await describe({ format: { format_name: "image2" }, streams: [stream({ codec_name: "mjpeg", width: 8, height: 8 })] }, "a.jpg");
  assert.equal(jpeg.container, "jpeg");
  assert.equal(jpeg.video?.codec, "jpeg");
  const heif = await describe(
    { format: { format_name: "mov,mp4,m4a,3gp,3g2,mj2", tags: { major_brand: "heic" } }, streams: [stream({ codec_name: "hevc", width: 8, height: 8, nb_frames: "1" })] },
    "a.heic",
  );
  assert.ok(heif.video?.still && heif.container === "heif");
  const gif = await describe({ format: { format_name: "gif", duration: "1" }, streams: [stream({ codec_name: "gif", width: 8, height: 8, nb_frames: "9" })] }, "a.gif");
  assert.ok(!gif.video?.still);
  await assert.rejects(
    describe({ format: { format_name: "png_pipe" }, streams: [stream({ codec_name: "png", width: 9000, height: 9000 })] }, "big.png"),
    /64-megapixel/,
  );
});

test("APNG duration is measured, and legacy SSA scripts are told apart from ASS", async () => {
  let measured = 0;
  const apng = await describe(
    { format: { format_name: "apng" }, streams: [stream({ codec_name: "apng", width: 8, height: 8, nb_frames: "3" })] },
    "a.png",
    async () => (measured++, 1.25),
  );
  assert.equal(apng.duration_ms, 1250);
  assert.equal(measured, 1);
  const folder = await mkdtemp(join(tmpdir(), "opencut-probe-"));
  try {
    const path = join(folder, "cues.ass");
    await writeFile(path, "[Script Info]\nScriptType: v4.00\n\n[V4 Styles]\n");
    const cues = await describe({ format: { format_name: "ass" }, streams: [stream({ codec_type: "subtitle", codec_name: "ass" })] }, path);
    assert.deepEqual(cues.subtitle, { index: 0, codec: "ssa" });
    await writeFile(path, "[Script Info]\nScriptType: v4.00+\n\n[V4+ Styles]\n");
    assert.equal((await describe({ format: { format_name: "ass" }, streams: [stream({ codec_type: "subtitle", codec_name: "ass" })] }, path)).subtitle?.codec, "ass");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
