import { GetYouTubeTranscript } from "@tubeagentkit/getyoutubetranscript";
import { tool } from "ai";
import { z } from "zod";

export const API_KEY_ENV = "GETYOUTUBETRANSCRIPT_API_KEY";

export interface GetYouTubeTranscriptToolOptions {
  /** API key. Defaults to the GETYOUTUBETRANSCRIPT_API_KEY environment variable. */
  apiKey?: string;
  /** Bring your own client (e.g. for testing). Takes precedence over apiKey. */
  client?: Pick<GetYouTubeTranscript, "getTranscript" | "search" | "listChannelVideos">;
}

/** The client is created on first use, so importing or building the tools never throws. */
function lazyClient(options: GetYouTubeTranscriptToolOptions) {
  let client = options.client;
  return () => {
    if (!client) {
      const apiKey = options.apiKey ?? process.env[API_KEY_ENV];
      if (!apiKey) {
        throw new Error(
          `A GetYouTubeTranscript API key is required. Pass { apiKey } or set ${API_KEY_ENV}. ` +
            "Get one at https://getyoutubetranscript.com/dashboard",
        );
      }
      client = new GetYouTubeTranscript({ apiKey });
    }
    return client;
  };
}

/** "1:05", or "1:02:05" past an hour (the clock YouTube shows). */
export function formatPlayerTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Tool: the transcript of one YouTube video, optionally as `[m:ss] text` lines. */
export function youtubeTranscript(options: GetYouTubeTranscriptToolOptions = {}) {
  const getClient = lazyClient(options);
  return tool({
    description:
      "Get the transcript (spoken text) of a YouTube video from its URL or video ID, with the title and channel. " +
      "Set timestamps to true to get one [m:ss] line per caption, for quoting or linking moments.",
    inputSchema: z.object({
      video: z.string().describe("YouTube video URL (watch, youtu.be, Shorts or live) or the 11-character video ID."),
      language: z.string().optional().describe("Optional caption language code, e.g. 'en' or 'es'."),
      timestamps: z.boolean().optional().describe("True to prefix each caption line with its start time."),
    }),
    execute: async ({ video, language, timestamps }) => {
      const data = await getClient().getTranscript({ v: video, language, timestamps: timestamps ?? false });
      const transcript =
        timestamps && data.segments?.length
          ? data.segments.map((s) => `[${formatPlayerTime(s.start)}] ${s.text}`).join("\n")
          : data.transcript;
      return {
        videoId: data.video_id,
        title: data.title,
        channel: data.author_name,
        language: data.language_code,
        wordCount: data.word_count,
        transcript,
      };
    },
  });
}

/** Tool: search YouTube for videos or channels. */
export function youtubeSearch(options: GetYouTubeTranscriptToolOptions = {}) {
  const getClient = lazyClient(options);
  return tool({
    description:
      "Search YouTube for videos or channels. Returns titles, video or channel IDs, links, channel, views, length " +
      "and upload date, plus a continuationToken to pass back as pageToken for the next page.",
    inputSchema: z.object({
      query: z.string().describe("What to search YouTube for."),
      type: z.enum(["video", "channel"]).optional().describe("Search for videos (default) or channels."),
      pageToken: z.string().optional().describe("continuationToken from a previous search, for the next page."),
    }),
    execute: async ({ query, type, pageToken }) => {
      const data = await getClient().search({ q: query, type, pageToken });
      return {
        results: data.video_results ?? data.channel_results ?? [],
        // The API returns a top-level continuation_token (the SDK's SearchData type predates it).
        continuationToken: (data.continuation_token as string | undefined) ?? null,
      };
    },
  });
}

/** Tool: a YouTube channel's videos, newest first, page by page. */
export function youtubeChannelVideos(options: GetYouTubeTranscriptToolOptions = {}) {
  const getClient = lazyClient(options);
  return tool({
    description:
      "List a YouTube channel's videos, newest first, one page at a time. Give the channel for the first page, " +
      "then pass continuationToken as continuation for later pages. Useful before getting transcripts for a channel.",
    inputSchema: z.object({
      channel: z.string().optional().describe("Channel @handle, URL or UC... ID. Required unless continuation is given."),
      continuation: z.string().optional().describe("continuationToken from a previous response, for the next page."),
    }),
    execute: async ({ channel, continuation }) => {
      if (!channel && !continuation) {
        throw new Error("Give a channel for the first page, or a continuation token for later pages.");
      }
      const data = await getClient().listChannelVideos(continuation ? { continuation } : { channel });
      return { videos: data.videos, hasMore: data.has_more, continuationToken: data.continuation_token ?? null };
    },
  });
}

/** All three tools, ready to spread into `tools`. */
export function getYouTubeTranscriptTools(options: GetYouTubeTranscriptToolOptions = {}) {
  return {
    youtubeTranscript: youtubeTranscript(options),
    youtubeSearch: youtubeSearch(options),
    youtubeChannelVideos: youtubeChannelVideos(options),
  };
}
