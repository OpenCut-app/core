# ffmpeg

The media backend for Node: `createFfmpegBackend({ ffmpeg, ffprobe })` returns a `MediaBackend<string>` that works on file paths. It reads the build's encoder, decoder and format tables once, and reports only the containers and codecs that build can handle. Every FFmpeg option lives here: encoders and presets for each codec, quality scales for each picture format, muxer options, two-pass rate control for size limits, filters for frame rates, stills, waveforms and palettes. HEIF and Photoshop files are wrapped here from what FFmpeg writes.

```sh
npm test   # argument, capability and probe tests, and the shared contract against the installed FFmpeg
```
