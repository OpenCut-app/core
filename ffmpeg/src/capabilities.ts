import { support, type Capabilities, type Stream, type Support } from "../../media/coding.ts";
import { codecs, containers } from "./vocabulary.ts";

/** What one FFmpeg build lists. A missing list means "assume all". */
export interface Build {
  encoders: Set<string>;
  decoders?: Set<string>;
  muxers?: Set<string>;
  demuxers?: Set<string>;
}

const streams: Stream[] = ["video", "image", "audio", "subtitle"];

function encodes(build: Build, codec: string, stream: Stream) {
  const entry = codecs[codec];
  if (!entry) return false;
  return build.encoders.has(stream === "image" ? (entry.still ?? entry.encoder) : entry.encoder);
}

function decodes(build: Build, codec: string) {
  const entry = codecs[codec];
  if (!entry || !build.decoders) return Boolean(entry);
  return (entry.decoders ?? [codec]).some((name) => build.decoders!.has(name));
}

/** The containers and codecs a build can write and read, in media vocabulary. */
export function capabilitiesOf(build: Build): Capabilities {
  const write: Support[] = [];
  const read: Support[] = [];
  for (const [name, container] of Object.entries(containers)) {
    const writing = support(name);
    const reading = support(name);
    for (const stream of streams) {
      for (const codec of container[stream] ?? []) {
        if (encodes(build, codec, stream)) writing[stream].push(codec);
        if (decodes(build, codec)) reading[stream].push(codec);
      }
    }
    // Read pictures back as both stills and frames of a timed stream.
    for (const codec of reading.image) if (!reading.video.includes(codec)) reading.video.push(codec);
    if (!build.muxers || build.muxers.has(container.muxer)) {
      if (streams.some((stream) => writing[stream].length)) write.push(writing);
    }
    if (!build.demuxers || build.demuxers.has(container.demuxer ?? container.muxer)) {
      if (streams.some((stream) => reading[stream].length)) read.push(reading);
    }
  }
  // Holding a still and drawing a waveform are standard filters in every build.
  return { read, write, pictures: ["stream", "still", "waveform"] };
}

// `ffmpeg -encoders` and `-decoders` print flags, then the name.
export function codecNames(listing: string) {
  return new Set([...listing.matchAll(/^ *[AVS]\S{5}\s+([\w-]+)/gm)].map((match) => match[1]));
}

// `ffmpeg -muxers` and `-demuxers` print D/E (and on newer builds d) flags, then
// one or more comma-separated names.
export function formatNames(listing: string) {
  const names = new Set<string>();
  const body = listing.slice(listing.indexOf("--") + 2);
  for (const match of body.matchAll(/^ ?[D. ][E. ][d. ]? +([\w,-]+) /gm)) {
    for (const name of match[1].split(",")) names.add(name);
  }
  return names;
}
