import { CanvasSink } from "mediabunny";
import type { Frames } from "../../media/coding.ts";
import { open, pick, tracksOf } from "./media.ts";

/** Small gray pictures: every `every`th decoded picture after `seek_ms`, `count` at most. */
export async function frames(blob: Blob, request: Frames, signal?: AbortSignal): Promise<Uint8Array[]> {
  signal?.throwIfAborted();
  const input = open(blob);
  try {
    const track = pick(await tracksOf(input), request.stream, "video");
    if (!(await track.canDecode())) throw new Error("This browser cannot decode the file's video.");
    const { width, height } = request;
    const sink = new CanvasSink(track, { width, height, fit: "fill" });
    const every = Math.max(1, request.every);
    const out: Uint8Array[] = [];
    let index = 0;
    for await (const { canvas } of sink.canvases(request.seek_ms / 1000)) {
      signal?.throwIfAborted();
      if (out.length >= request.count) break;
      if (index++ % every) continue;
      const context = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
      const { data } = context.getImageData(0, 0, width, height);
      const gray = new Uint8Array(width * height);
      for (let i = 0; i < gray.length; i++)
        gray[i] = Math.round(0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!);
      out.push(gray);
    }
    return out;
  } finally {
    input.dispose();
  }
}
