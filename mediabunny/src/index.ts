import type { MediaBackend } from "../../media/coding.ts";
import { assemble } from "./capabilities.ts";
import { encode } from "./encode.ts";
import { frames } from "./frames.ts";
import { browser } from "./platform.ts";
import { probe } from "./probe.ts";
import { samples } from "./samples.ts";

/**
 * The browser's media backend: Mediabunny and WebCodecs for timed media, the
 * canvas for still pictures. Capabilities are what this browser can do now.
 */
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
