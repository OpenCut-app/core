// Single pictures: decoding one from a file, scaling it, and writing it.
import { CanvasSink } from "mediabunny";
import type { Video } from "../../media/coding.ts";
import { imageOf, open, pick, tracksOf } from "./media.ts";
import type { Image } from "./names.ts";

/** The picture a job starts from, at its own size: an image file, or a frame of a video. */
export async function picture(blob: Blob, video: Video): Promise<ImageBitmap> {
  const image = await imageOf(blob);
  if (image) {
    try {
      return await createImageBitmap(blob);
    } catch {
      throw new Error(`This ${image.container.toUpperCase()} picture cannot be decoded.`);
    }
  }
  const input = open(blob);
  try {
    const track = pick(await tracksOf(input), video.stream, "video");
    if (!(await track.canDecode())) throw new Error("This browser cannot decode the file's video.");
    let index = 0;
    for await (const { canvas } of new CanvasSink(track).canvases(video.seek_ms / 1000)) {
      if (index++ === video.frame) return await createImageBitmap(canvas);
    }
    throw new Error("The video has no picture at that point.");
  } finally {
    input.dispose();
  }
}

/** The output size: zero keeps the picture's own, and one side alone keeps its shape. */
export function fit(width: number, height: number, wanted: Pick<Video, "width" | "height">): [number, number] {
  if (wanted.width && wanted.height) return [wanted.width, wanted.height];
  if (wanted.width) return [wanted.width, Math.max(1, Math.round((height * wanted.width) / width))];
  if (wanted.height) return [Math.max(1, Math.round((width * wanted.height) / height)), wanted.height];
  return [width, height];
}

/** Draw a picture onto a canvas of the given size, resampled smoothly. */
export async function draw(source: ImageBitmap, width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d")!;
  const scaled =
    source.width === width && source.height === height
      ? source
      : await createImageBitmap(source, { resizeWidth: width, resizeHeight: height, resizeQuality: "high" });
  context.drawImage(scaled, 0, 0);
  if (scaled !== source) scaled.close();
  return canvas;
}

export async function writePicture(blob: Blob, video: Video, image: Image): Promise<Blob> {
  const source = await picture(blob, video);
  try {
    const canvas = await draw(source, ...fit(source.width, source.height, video));
    const lossy = image.mime !== "image/png";
    const result = await canvas.convertToBlob({
      type: image.mime,
      quality: lossy && video.quality ? video.quality / 100 : undefined,
    });
    if (result.type !== image.mime) throw new Error(`This browser cannot write ${image.container.toUpperCase()} pictures.`);
    return result;
  } finally {
    source.close();
  }
}
