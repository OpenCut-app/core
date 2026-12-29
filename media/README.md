# media

Stream time, sample positions and bitrates, plus `media.coding`: decoding and encoding as a platform capability.

## Decoding and encoding

Planning code asks the question; a backend answers it.

- `media.coding.Backend` is the service planning code names in `needs`: `reads`, `writes` (a container, a stream kind and a codec) and `draws` (a video stream made from a still or a waveform).
- `Backend.Reported(capabilities)` supplies it from a backend's own report, `Capabilities`: what it reads and writes, per container and stream kind. `Backend.Unrestricted` allows everything, for listing names before a backend exists.
- A host runs a planned `Job` (one output file: container, video or still picture, audio, subtitles, size limit) on its backend, and reads files into `Info`.
- [`coding.ts`](coding.ts) is the same data for TypeScript, with `MediaBackend<File>`: `capabilities`, `probe`, `encode`, `frames` (small gray pictures) and `samples` (decoded sound). [`contract.ts`](contract.ts) holds the scenarios every backend runs in its own tests, on the files in [`fixtures`](fixtures/).

Data crosses between Blood and the host as JSON in these shapes. Nothing here names a backend, a library or a command-line option.

## Vocabulary

Containers are file formats, by their usual extension: `mp4`, `mov`, `m4a`, `3gp`, `3g2`, `f4v`, `mkv`, `mka`, `webm`, `avi`, `mpeg`, `vob`, `ts`, `m2ts`, `flv`, `ogv`, `ogg`, `opus`, `asf`, `wma`, `mp3`, `wav`, `flac`, `aac` (ADTS), `aiff`, `caf`, `ac3`, `eac3`, `wv`, `mp2`, `amr`, `au`, `tta`, `w64`, `dts`; subtitles `srt`, `vtt`, `ass`, `ttml`, `lrc`; pictures `png`, `jpeg`, `webp`, `gif`, `apng`, `avif`, `heif`, `tiff`, `bmp`, `ico`, `jxl`, `jp2`, `psd` and the other single-picture formats.

Codecs:

| Kind | Names |
|---|---|
| Video | `h264`, `hevc`, `av1`, `vp8`, `vp9`, `prores`, `mpeg4`, `mpeg2`, `theora`, `wmv2` |
| Pictures | `jpeg`, `png`, `webp`, `gif`, `apng`, `tiff`, `bmp`, `jpegxl`, `jpeg2000`, `targa`, `qoi`, `exr`, `hdr`, `dpx`, `ppm`, `pgm`, `pbm`, `pam`, `pcx`, `sgi`, `pfm`, `jpegls`, `xbm`, `rgba` (uncompressed); AVIF and HEIF pictures are `av1` and `hevc` |
| Audio | `aac`, `mp3`, `opus`, `vorbis`, `flac`, `alac`, `ac3`, `eac3`, `dts`, `mp2`, `wmav2`, `amr_nb`, `wavpack`, `tta`, and PCM as `pcm_` + sign and bits + byte order: `pcm_s16le`, `pcm_s24le`, `pcm_f32le`, `pcm_s16be`, … `pcm_u8`, `pcm_mulaw`, `pcm_alaw` |
| Subtitles | `subrip`, `webvtt`, `ass`, `ssa` (legacy scripts, read only), `ttml`, `mov_text` |

A still picture is an `image` stream; an animated WebP, GIF, APNG or AVIF holds a `video` stream in that picture container.
