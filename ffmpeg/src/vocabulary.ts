// How media vocabulary maps onto FFmpeg: encoders and decoders for each
// codec, muxers and their options for each container.

interface Codec {
  /** Encoder for a timed stream, and for a single picture when it differs. */
  encoder: string;
  still?: string;
  /** Decoders that read it; any one is enough. Defaults to the codec name. */
  decoders?: string[];
}

export const codecs: Record<string, Codec> = {
  h264: { encoder: "libx264" },
  hevc: { encoder: "libx265" },
  av1: { encoder: "libaom-av1", decoders: ["libdav1d", "av1", "libaom-av1"] },
  vp8: { encoder: "libvpx", decoders: ["vp8", "libvpx"] },
  vp9: { encoder: "libvpx-vp9", decoders: ["vp9", "libvpx-vp9"] },
  prores: { encoder: "prores_ks" },
  mpeg4: { encoder: "mpeg4" },
  mpeg2: { encoder: "mpeg2video", decoders: ["mpeg2video"] },
  theora: { encoder: "libtheora", decoders: ["theora"] },
  wmv2: { encoder: "wmv2" },
  png: { encoder: "png" },
  jpeg: { encoder: "mjpeg", decoders: ["mjpeg"] },
  webp: { encoder: "libwebp_anim", still: "libwebp", decoders: ["webp"] },
  gif: { encoder: "gif" },
  apng: { encoder: "apng" },
  tiff: { encoder: "tiff" },
  bmp: { encoder: "bmp" },
  jpegxl: { encoder: "libjxl_anim", still: "libjxl", decoders: ["libjxl", "jpegxl"] },
  jpeg2000: { encoder: "jpeg2000", decoders: ["jpeg2000", "libopenjpeg"] },
  targa: { encoder: "targa" },
  qoi: { encoder: "qoi" },
  exr: { encoder: "exr" },
  hdr: { encoder: "hdr" },
  dpx: { encoder: "dpx" },
  ppm: { encoder: "ppm" },
  pgm: { encoder: "pgm" },
  pbm: { encoder: "pbm" },
  pam: { encoder: "pam" },
  pcx: { encoder: "pcx" },
  sgi: { encoder: "sgi" },
  pfm: { encoder: "pfm" },
  jpegls: { encoder: "jpegls" },
  xbm: { encoder: "xbm" },
  rgba: { encoder: "rawvideo" },
  aac: { encoder: "aac" },
  mp3: { encoder: "libmp3lame", decoders: ["mp3float", "mp3"] },
  opus: { encoder: "libopus", decoders: ["opus", "libopus"] },
  vorbis: { encoder: "libvorbis", decoders: ["vorbis", "libvorbis"] },
  flac: { encoder: "flac" },
  alac: { encoder: "alac" },
  pcm_s16le: { encoder: "pcm_s16le" },
  pcm_s16be: { encoder: "pcm_s16be" },
  pcm_s24le: { encoder: "pcm_s24le" },
  pcm_s24be: { encoder: "pcm_s24be" },
  pcm_s32le: { encoder: "pcm_s32le" },
  pcm_f32le: { encoder: "pcm_f32le" },
  pcm_u8: { encoder: "pcm_u8" },
  ac3: { encoder: "ac3" },
  eac3: { encoder: "eac3" },
  mp2: { encoder: "mp2" },
  wmav2: { encoder: "wmav2" },
  amr_nb: { encoder: "libopencore_amrnb", decoders: ["amrnb", "libopencore_amrnb"] },
  dts: { encoder: "dca", decoders: ["dca"] },
  wavpack: { encoder: "wavpack" },
  tta: { encoder: "tta" },
  subrip: { encoder: "subrip", decoders: ["subrip", "srt"] },
  webvtt: { encoder: "webvtt" },
  ass: { encoder: "ass", decoders: ["ass", "ssa"] },
  ttml: { encoder: "ttml", decoders: [] },
  mov_text: { encoder: "mov_text" },
};

interface Container {
  /** Muxer that writes it, and the demuxer that reads it when it differs. */
  muxer: string;
  demuxer?: string;
  /** FFmpeg picks the muxer from this filename extension. */
  extension: string;
  /** Output options for this container. */
  options?: string[];
  video?: string[];
  image?: string[];
  audio?: string[];
  subtitle?: string[];
}

const pcm = ["pcm_s16le", "pcm_s24le", "pcm_s32le", "pcm_f32le", "pcm_u8"];
const mp4Audio = ["aac", "mp3", "opus", "flac", "alac", "ac3", "eac3"];
const lossyAudio = ["aac", "mp3", "opus", "vorbis", "ac3", "eac3", "dts"];

function picture(codec: string, muxer = "image2", extension = codec, moving = false): Container {
  return { muxer, extension, image: [codec], video: moving ? [codec] : [] };
}

export const containers: Record<string, Container> = {
  mp4: {
    muxer: "mp4",
    demuxer: "mov",
    extension: "mp4",
    options: ["-movflags", "+faststart", "-f", "mp4"],
    video: ["h264", "hevc", "av1", "vp9", "mpeg4"],
    audio: mp4Audio,
    subtitle: ["mov_text"],
  },
  mov: {
    muxer: "mov",
    extension: "mov",
    options: ["-movflags", "+faststart"],
    video: ["h264", "hevc", "prores", "av1", "mpeg4"],
    audio: ["aac", "alac", "mp3", "ac3", "pcm_s16le", "pcm_s24le", "pcm_s16be", "pcm_f32le"],
    subtitle: ["mov_text"],
  },
  m4a: { muxer: "ipod", demuxer: "mov", extension: "m4a", options: ["-f", "ipod"], audio: ["aac", "alac"] },
  "3gp": { muxer: "3gp", demuxer: "mov", extension: "3gp", video: ["h264", "mpeg4"], audio: ["aac", "amr_nb"] },
  "3g2": { muxer: "3g2", demuxer: "mov", extension: "3g2", video: ["h264", "mpeg4"], audio: ["aac", "amr_nb"] },
  f4v: { muxer: "f4v", demuxer: "mov", extension: "f4v", video: ["h264"], audio: ["aac", "mp3"] },
  webm: {
    muxer: "webm",
    demuxer: "matroska",
    extension: "webm",
    video: ["vp8", "vp9", "av1"],
    audio: ["opus", "vorbis"],
    subtitle: ["webvtt"],
  },
  mkv: {
    muxer: "matroska",
    extension: "mkv",
    video: ["h264", "hevc", "av1", "vp8", "vp9", "mpeg4", "mpeg2", "prores", "theora"],
    audio: [...lossyAudio, "flac", "alac", ...pcm],
    subtitle: ["subrip", "ass", "webvtt"],
  },
  mka: { muxer: "matroska", extension: "mka", audio: [...lossyAudio, "flac", "alac", ...pcm] },
  avi: { muxer: "avi", extension: "avi", video: ["mpeg4", "h264"], audio: ["mp3", "ac3", "mp2", "pcm_s16le"] },
  mpeg: { muxer: "mpeg", extension: "mpeg", video: ["mpeg2"], audio: ["mp2", "ac3", "mp3"] },
  vob: { muxer: "vob", demuxer: "mpeg", extension: "vob", video: ["mpeg2"], audio: ["ac3", "mp2"] },
  ts: { muxer: "mpegts", extension: "ts", video: ["h264", "hevc", "mpeg2"], audio: ["aac", "ac3", "eac3", "mp2", "mp3"] },
  m2ts: {
    muxer: "mpegts",
    extension: "m2ts",
    options: ["-mpegts_m2ts_mode", "1"],
    video: ["h264", "hevc", "mpeg2"],
    audio: ["ac3", "eac3", "aac", "mp2"],
  },
  flv: { muxer: "flv", extension: "flv", video: ["h264"], audio: ["aac", "mp3"] },
  ogv: { muxer: "ogv", demuxer: "ogg", extension: "ogv", video: ["theora", "vp8"], audio: ["vorbis", "opus", "flac"] },
  asf: { muxer: "asf", extension: "asf", video: ["wmv2"], audio: ["wmav2", "mp3"] },
  wma: { muxer: "asf", extension: "wma", audio: ["wmav2"] },
  mp3: { muxer: "mp3", extension: "mp3", audio: ["mp3"] },
  wav: { muxer: "wav", extension: "wav", audio: pcm },
  flac: { muxer: "flac", extension: "flac", audio: ["flac"] },
  aac: { muxer: "adts", demuxer: "aac", extension: "aac", audio: ["aac"] },
  ogg: { muxer: "ogg", extension: "ogg", audio: ["vorbis", "opus", "flac"] },
  opus: { muxer: "opus", demuxer: "ogg", extension: "opus", audio: ["opus"] },
  aiff: { muxer: "aiff", extension: "aiff", audio: ["pcm_s16be", "pcm_s24be"] },
  caf: { muxer: "caf", extension: "caf", audio: ["pcm_s16le", "pcm_s24le", "alac", "aac"] },
  ac3: { muxer: "ac3", extension: "ac3", audio: ["ac3"] },
  eac3: { muxer: "eac3", extension: "eac3", audio: ["eac3"] },
  wv: { muxer: "wv", extension: "wv", audio: ["wavpack"] },
  mp2: { muxer: "mp2", demuxer: "mp3", extension: "mp2", audio: ["mp2"] },
  amr: { muxer: "amr", extension: "amr", audio: ["amr_nb"] },
  au: { muxer: "au", extension: "au", audio: ["pcm_s16be"] },
  tta: { muxer: "tta", extension: "tta", audio: ["tta"] },
  w64: { muxer: "w64", extension: "w64", audio: ["pcm_s16le", "pcm_s24le"] },
  dts: { muxer: "dts", extension: "dts", audio: ["dts"] },
  srt: { muxer: "srt", extension: "srt", subtitle: ["subrip"] },
  vtt: { muxer: "webvtt", extension: "vtt", subtitle: ["webvtt"] },
  ass: { muxer: "ass", extension: "ass", subtitle: ["ass"] },
  ttml: { muxer: "ttml", extension: "ttml", subtitle: ["ttml"] },
  lrc: { muxer: "lrc", extension: "lrc", subtitle: ["subrip"] },
  webp: picture("webp", "webp", "webp", true),
  jpeg: picture("jpeg", "image2", "jpg"),
  png: picture("png"),
  avif: { ...picture("av1", "avif", "avif", true), demuxer: "mov" },
  gif: picture("gif", "gif", "gif", true),
  apng: { muxer: "apng", extension: "apng", image: [], video: ["apng"] },
  tiff: picture("tiff"),
  bmp: picture("bmp"),
  ico: { muxer: "ico", extension: "ico", image: ["png", "bmp"] },
  jxl: picture("jpegxl", "image2", "jxl"),
  jp2: picture("jpeg2000", "image2", "jp2"),
  tga: picture("targa", "image2", "tga"),
  qoi: picture("qoi"),
  exr: picture("exr"),
  hdr: picture("hdr"),
  dpx: picture("dpx"),
  ppm: picture("ppm"),
  pgm: picture("pgm"),
  pbm: picture("pbm"),
  pam: picture("pam"),
  pcx: picture("pcx"),
  sgi: picture("sgi"),
  pfm: picture("pfm"),
  jls: picture("jpegls", "image2", "jls"),
  xbm: picture("xbm"),
  // FFmpeg writes neither directly: the adapter wraps raw RGBA pixels in a
  // Photoshop composite, and a one-sample HEVC MP4 in a HEIF image.
  psd: { muxer: "rawvideo", demuxer: "image2", extension: "rgba", options: ["-f", "rawvideo"], image: ["rgba"] },
  heif: { muxer: "mp4", demuxer: "mov", extension: "mp4", options: ["-f", "mp4"], image: ["hevc"] },
};

/** Containers holding pictures rather than movies. */
export function isPictureContainer(container: string) {
  return Boolean(containers[container]?.image?.length) || container === "apng";
}
