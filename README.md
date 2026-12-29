The building blocks every OpenCut product is made of.

- [foundation](foundation/) provides time, geometry, color, curves and byte utilities.
- [media](media/) calculates stream timestamps, audio sample positions and video bitrates, and defines how products decode and encode media without knowing which backend does it.
- [ffmpeg](ffmpeg/) is that backend in Node, through the FFmpeg and ffprobe command-line tools.
- [mediabunny](mediabunny/) is that backend in browsers, through Mediabunny, WebCodecs and the canvas.

`foundation` and `media` are Blood packages. The two backends are TypeScript packages; they depend on `media`, never the reverse.

## Commands

```sh
blood check && blood test             # the Blood packages
npm ci && npm test                    # the backends, against the shared contract
node node_modules/typescript/bin/tsc --noEmit -p .
```

The FFmpeg tests need `ffmpeg` and `ffprobe` on `PATH` (or `OPENCUT_FFMPEG_FOLDER`). The browser tests use an installed Chrome, Playwright's Chromium, or the browser at `OPENCUT_BROWSER`, and skip when none starts.

## License

[MIT](LICENSE)
