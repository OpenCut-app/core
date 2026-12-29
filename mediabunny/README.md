# mediabunny

The media backend for browsers: `createMediabunnyBackend()` returns a `MediaBackend<Blob>`. Timed media goes through [Mediabunny](https://mediabunny.dev) 1.66.8 (MPL-2.0) and WebCodecs; still pictures through `createImageBitmap`, `ImageDecoder` and the canvas. Its capabilities are what the current browser can decode and encode, checked when the backend is created. A host that registers Mediabunny's encoder extensions before that sees them reported.

```sh
npm test   # mapping and capability tests in Node, and the shared contract in a headless browser
```
