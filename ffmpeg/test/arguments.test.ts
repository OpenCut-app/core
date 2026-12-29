import assert from "node:assert/strict";
import test from "node:test";
import { audio, job, video } from "../../media/coding.ts";
import { encodeArguments } from "../src/arguments.ts";

const run = (j: Parameters<typeof encodeArguments>[1], pass: 0 | 1 | 2 = 0) =>
  encodeArguments("in.mov", j, "out.file", pass, "stats");

function contains(args: string[], ...sequence: string[]) {
  const at = args.findIndex((_, i) => sequence.every((value, j) => args[i + j] === value));
  assert.ok(at >= 0, `${JSON.stringify(sequence)} in ${JSON.stringify(args)}`);
}

test("a still uses one frame and each format's own quality scale", () => {
  const still = (container: string, codec: string, quality = 82) =>
    run(job({ container, video: video({ codec, still: true, width: 1200, height: 900, quality }) }));
  contains(still("jpeg", "jpeg"), "-c:v", "mjpeg", "-frames:v", "1", "-q:v", "6", "-pix_fmt", "yuvj444p");
  contains(still("jpeg", "jpeg", 100), "-q:v", "2");
  contains(still("webp", "webp"), "-c:v", "libwebp", "-frames:v", "1", "-quality", "82");
  contains(still("avif", "av1"), "-c:v", "libaom-av1", "-frames:v", "1", "-cpu-used", "6", "-still-picture", "1", "-crf", "18");
  contains(still("jxl", "jpegxl"), "-c:v", "libjxl", "-frames:v", "1", "-distance", "1", "-effort", "5");
  contains(still("jxl", "jpegxl", 95), "-distance", "0");
  contains(still("ico", "png"), "-c:v", "png", "-frames:v", "1", "-pix_fmt", "rgba");
  contains(still("psd", "rgba"), "-c:v", "rawvideo", "-frames:v", "1", "-pix_fmt", "rgba");
  assert.equal(still("psd", "rgba").at(-3), "-f");
  const heic = still("heif", "hevc");
  contains(heic, "-c:v", "libx265", "-frames:v", "1", "-pix_fmt", "yuv420p", "-preset", "fast", "-crf", "15");
  contains(heic, "-tag:v", "hvc1", "-threads:v", "1", "-vf", "scale=1200:900:flags=lanczos,setsar=1", "-f", "mp4", "out.file");
  const odd = run(job({ container: "heif", video: video({ codec: "hevc", still: true, width: 1201, height: 900, quality: 82 }) }));
  contains(odd, "-pix_fmt", "yuv444p");
});

test("a chosen frame is selected by number or reached by seeking", () => {
  const frame = run(job({ container: "png", video: video({ codec: "png", still: true, width: 64, height: 36, frame: 12 }) }));
  contains(frame, "-vf", "select=eq(n\\,12),scale=64:36:flags=lanczos,setsar=1");
  const seek = run(job({ container: "png", video: video({ codec: "png", still: true, width: 64, height: 36, seek_ms: 2500 }) }));
  contains(seek, "-ss", "2.5", "-i", "in.mov");
  assert.ok(!run(job({ container: "png", video: video({ codec: "png", still: true, width: 1, height: 1 }) })).includes("-ss"));
});

test("animations loop, cap their frame rate and give GIF a palette per frame", () => {
  const gif = run(
    job({ container: "gif", video: video({ codec: "gif", width: 540, height: 960, max_frame_rate: 20, repeat: true }) }),
  );
  assert.ok(!gif.includes("-frames:v"));
  contains(gif, "-c:v", "gif", "-loop", "0");
  assert.match(gif[gif.indexOf("-vf") + 1], /^fps=20,scale=540:960:flags=lanczos,setsar=1,split\[pixels\]\[colors\];.*palettegen/);
  contains(run(job({ container: "apng", video: video({ codec: "apng", width: 9, height: 9, repeat: true }) })), "-c:v", "apng", "-plays", "0");
  const webp = run(job({ container: "webp", video: video({ codec: "webp", width: 9, height: 9, quality: 82, repeat: true }) }));
  contains(webp, "-c:v", "libwebp_anim", "-quality", "82", "-loop", "0");
  const avif = run(job({ container: "avif", video: video({ codec: "av1", width: 9, height: 9, quality: 82, repeat: true }) }));
  contains(avif, "-c:v", "libaom-av1", "-cpu-used", "7", "-crf", "18", "-loop", "0");
});

test("movies carry their rate controls, codec presets and container options", () => {
  const mp4 = run(
    job({
      container: "mp4",
      duration_ms: 1000,
      video: video({ codec: "hevc", stream: 0, width: 1920, height: 1080, bit_rate: 4_000_000 }),
      audio: audio({ codec: "aac", stream: 1, bit_rate: 128_000 }),
    }),
  );
  contains(mp4, "-map", "0:0", "-c:v", "libx265", "-pix_fmt", "yuv420p", "-b:v", "4000000", "-preset", "fast");
  contains(mp4, "-tag:v", "hvc1", "-threads:v", "1", "-vf", "scale=1920:1080:flags=lanczos,setsar=1");
  contains(mp4, "-map", "0:1", "-c:a", "aac", "-b:a", "128000", "-movflags", "+faststart", "-f", "mp4", "out.file");
  const prores = run(
    job({
      container: "mov",
      video: video({ codec: "prores", width: 1920, height: 1080 }),
      audio: audio({ codec: "pcm_s16le", stream: 1 }),
    }),
  );
  contains(prores, "-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le");
  contains(prores, "-c:a", "pcm_s16le", "-movflags", "+faststart");
  assert.ok(!prores.includes("-b:v") && !prores.includes("-b:a"));
  const mpeg = run(
    job({
      container: "mpeg",
      video: video({ codec: "mpeg2", width: 640, height: 480, bit_rate: 900_000, frame_rate: 30 }),
      audio: audio({ codec: "mp2", stream: 1, bit_rate: 192_000, sample_rate: 48000, channels: 2 }),
    }),
  );
  contains(mpeg, "-c:v", "mpeg2video", "-pix_fmt", "yuv420p", "-b:v", "900000", "-r", "30");
  contains(mpeg, "-c:a", "mp2", "-ar", "48000", "-b:a", "192000", "-ac", "2");
  contains(run(job({ container: "webm", video: video({ codec: "vp9", width: 2, height: 2, bit_rate: 64000 }) })), "-cpu-used", "4", "-row-mt", "1");
  contains(run(job({ container: "m2ts", video: video({ codec: "h264", width: 2, height: 2, bit_rate: 64000 }) })), "-preset", "veryfast", "-threads:v", "1");
  contains(run(job({ container: "m2ts", video: video({ codec: "h264", width: 2, height: 2 }) })), "-mpegts_m2ts_mode", "1", "out.file");
});

test("audio formats map codecs and only name the rates they set", () => {
  const mp3 = run(job({ container: "mp3", audio: audio({ codec: "mp3", bit_rate: 256000, channels: 2 }) }));
  assert.deepEqual(mp3.slice(mp3.indexOf("-c:a")), ["-c:a", "libmp3lame", "-b:a", "256000", "-ac", "2", "out.file"]);
  const wav = run(job({ container: "wav", audio: audio({ codec: "pcm_s16le" }) }));
  assert.deepEqual(wav.slice(wav.indexOf("-c:a")), ["-c:a", "pcm_s16le", "out.file"]);
  const amr = run(job({ container: "amr", audio: audio({ codec: "amr_nb", bit_rate: 12200, sample_rate: 8000, channels: 1 }) }));
  contains(amr, "-c:a", "libopencore_amrnb", "-ar", "8000", "-b:a", "12200", "-ac", "1");
  const dts = run(job({ container: "dts", audio: audio({ codec: "dts", bit_rate: 768000, sample_rate: 48000, channels: 2 }) }));
  contains(dts, "-c:a", "dca", "-strict", "-2", "-ar", "48000");
  contains(run(job({ container: "m4a", audio: audio({ codec: "alac" }) })), "-c:a", "alac", "-f", "ipod", "out.file");
  assert.ok(!run(job({ container: "mp3", audio: audio({ codec: "mp3" }) })).some((arg) => arg.startsWith("-map 0:")));
});

test("sound becomes a waveform and a still becomes a clip", () => {
  const waveform = run(
    job({
      container: "mp4",
      duration_ms: 4000,
      video: video({ codec: "h264", picture: "waveform", stream: 1, width: 1280, height: 720, frame_rate: 30, bit_rate: 900_000, colors: [0x9b8cff, 0x46dce7] }),
      audio: audio({ codec: "aac", stream: 1, bit_rate: 128000 }),
    }),
  );
  contains(
    waveform,
    "-filter_complex_threads",
    "1",
    "-filter_complex",
    "[0:1]showwaves=s=1280x720:mode=cline:rate=30:colors=0x9b8cff|0x46dce7:scale=sqrt:draw=full,setsar=1[v]",
    "-map",
    "[v]",
    "-c:v",
    "libx264",
  );
  assert.ok(!waveform.includes("-vf") && !waveform.includes("-r"));
  const clip = run(
    job({
      container: "mp4",
      duration_ms: 5000,
      video: video({ codec: "h264", picture: "still", width: 640, height: 480, frame_rate: 30, bit_rate: 500_000 }),
    }),
  );
  contains(clip, "-vf", "scale=640:480:flags=lanczos,setsar=1,tpad=stop_mode=clone:stop_duration=5,fps=30,trim=duration=5");
});

test("subtitles map one stream and size limits make video run in two passes", () => {
  const cues = run(job({ container: "vtt", subtitle: { codec: "webvtt", stream: 2 } }));
  contains(cues, "-map_chapters", "-1", "-map", "0:2", "-c:s", "webvtt", "out.file");
  const limited = job({
    container: "mp4",
    size_limit: 1_000_000,
    duration_ms: 1000,
    video: video({ codec: "h264", width: 2, height: 2, bit_rate: 64000 }),
    audio: audio({ codec: "aac", stream: 1, bit_rate: 48000 }),
  });
  const first = run(limited, 1);
  contains(first, "-pass", "1", "-passlogfile", "stats", "-an", "-f", "null", "-");
  assert.ok(!first.includes("-c:a") && !first.includes("+faststart"));
  contains(run(limited, 2), "-pass", "2", "-passlogfile", "stats", "-map", "0:1", "-c:a", "aac");
  const head = run(limited).slice(0, 23);
  assert.deepEqual(head.slice(0, 11), ["-hide_banner", "-nostdin", "-v", "error", "-xerror", "-n", "-progress", "pipe:1", "-nostats", "-filter_threads", "1"]);
  contains(head, "-protocol_whitelist", "file", "-threads", "1", "-max_pixels", "64000000", "-max_alloc", "256000000");
});
