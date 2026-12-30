import type { MediaBackend } from "../../media/coding.ts";
import { assemble } from "./capabilities.ts";
import { encode } from "./encode.ts";
import { frames } from "./frames.ts";
import { browser } from "./platform.ts";
import { probe } from "./probe.ts";
import { samples } from "./samples.ts";

export async function createMediabunnyBackend(): Promise<MediaBackend<Blob>> {
  const capabilities = await assemble(browser);
  return {
    capabilities,
    probe,
    encode: (blob, job, options) => encode(capabilities, blob, job, options),
    frames,
    samples,
  };
}
