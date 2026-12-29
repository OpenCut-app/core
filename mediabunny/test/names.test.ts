import assert from "node:assert/strict";
import { test } from "node:test";
import { audioCodec, audioCodecName, container, rational, sniffImage, tags, videoCodec, videoCodecName } from "../src/names.ts";

test("codecs translate both ways in the neutral vocabulary", () => {
  assert.equal(videoCodecName("avc"), "h264");
  assert.equal(videoCodec("h264"), "avc");
  assert.equal(videoCodec("avc"), undefined);
  assert.equal(audioCodecName("pcm-s16"), "pcm_s16le");
  assert.equal(audioCodecName("ulaw"), "pcm_mulaw");
  assert.equal(audioCodec("pcm_f32le"), "pcm-f32");
  assert.equal(audioCodec("pcm-s16"), undefined);
  assert.equal(videoCodecName(null), undefined);
});

test("containers name their Mediabunny format and MIME types", () => {
  assert.deepEqual(
    [container("m4a")?.format, container("m4a")?.audioOnly, container("m4a")?.mime],
    ["mp4", true, "audio/mp4"],
  );
  assert.deepEqual(container("opus")?.only, ["opus"]);
  assert.equal(container("aac")?.format, "adts");
  assert.equal(container("webm")?.audioMime, "audio/webm");
  assert.equal(container("avi"), undefined);
});

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(values.flatMap((value) => (typeof value === "string" ? [...value].map((c) => c.charCodeAt(0)) : [value])));

test("pictures are recognized by their bytes", () => {
  assert.equal(sniffImage(bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a, 0, 0))?.container, "png");
  assert.equal(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))?.container, "jpeg");
  assert.equal(sniffImage(bytes("GIF89a"))?.container, "gif");
  assert.equal(sniffImage(bytes("RIFF", 0, 0, 0, 0, "WEBPVP8 "))?.container, "webp");
  assert.equal(sniffImage(bytes("RIFF", 0, 0, 0, 0, "WAVEfmt "))?.container, undefined);
  assert.equal(sniffImage(bytes("BM", ...new Array(30).fill(0)))?.container, "bmp");
  const avif = bytes(0, 0, 0, 24, "ftyp", "mif1", 0, 0, 0, 0, "mif1", "avif");
  assert.deepEqual([sniffImage(avif)?.container, sniffImage(avif)?.codec], ["avif", "av1"]);
  assert.equal(sniffImage(bytes(0, 0, 0, 20, "ftyp", "isom", 0, 0, 2, 0, "isom"))?.container, undefined);
});

test("frame rates become fractions of integers", () => {
  assert.deepEqual(rational(30), [30, 1]);
  assert.deepEqual(rational(29.999), [30, 1]);
  assert.deepEqual(rational(30000 / 1001), [30000, 1001]);
  assert.deepEqual(rational(24000 / 1001), [24000, 1001]);
  assert.deepEqual(rational(12.5), [25, 2]);
  assert.deepEqual(rational(0), [0, 1]);
  assert.deepEqual(rational(Number.NaN), [0, 1]);
});

test("tags become strings", () => {
  assert.deepEqual(tags({ title: "T", trackNumber: 3, albumArtist: "A", date: new Date("2020-01-02T00:00:00Z"), images: [] }), {
    title: "T",
    album_artist: "A",
    date: "2020-01-02T00:00:00.000Z",
    track: "3",
  });
});
