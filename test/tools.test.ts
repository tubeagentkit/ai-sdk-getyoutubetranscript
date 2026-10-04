import { generateText, isStepCount } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it, vi } from "vitest";
import {
  formatPlayerTime,
  getYouTubeTranscriptTools,
  youtubeChannelVideos,
  youtubeSearch,
  youtubeTranscript,
} from "../src/index";

const TRANSCRIPT = {
  video_id: "jNQXAC9IVRw",
  language_code: "en",
  title: "Me at the zoo",
  author_name: "jawed",
  author_url: "",
  thumbnail_url: "",
  transcript: "All right, so here we are",
  word_count: 6,
  segments: [{ start: 61, duration: 2, text: "All right, so here we are" }],
};

function fakeClient() {
  return {
    getTranscript: vi.fn().mockResolvedValue(TRANSCRIPT),
    search: vi.fn().mockResolvedValue({ video_results: [{ title: "x" }], continuation_token: "tok" }),
    listChannelVideos: vi.fn().mockResolvedValue({ videos: [{ id: "a" }], has_more: true, continuation_token: "c2" }),
  };
}

const ctx = { toolCallId: "1", messages: [] } as never;

describe("formatPlayerTime", () => {
  it("uses the YouTube clock", () => {
    expect(formatPlayerTime(5.4)).toBe("0:05");
    expect(formatPlayerTime(65)).toBe("1:05");
    expect(formatPlayerTime(3725)).toBe("1:02:05");
  });
});

describe("youtubeTranscript", () => {
  it("returns metadata and plain text", async () => {
    const client = fakeClient();
    const out = await youtubeTranscript({ client }).execute!({ video: "https://youtu.be/jNQXAC9IVRw" }, ctx);
    expect(client.getTranscript).toHaveBeenCalledWith({ v: "https://youtu.be/jNQXAC9IVRw", language: undefined, timestamps: false });
    expect(out).toEqual({
      videoId: "jNQXAC9IVRw",
      title: "Me at the zoo",
      channel: "jawed",
      language: "en",
      wordCount: 6,
      transcript: "All right, so here we are",
    });
  });

  it("formats timestamps as [m:ss] lines", async () => {
    const out = await youtubeTranscript({ client: fakeClient() }).execute!({ video: "x", timestamps: true }, ctx);
    expect((out as { transcript: string }).transcript).toBe("[1:01] All right, so here we are");
  });

  it("explains a missing key only when the tool runs", async () => {
    const saved = process.env.GETYOUTUBETRANSCRIPT_API_KEY;
    delete process.env.GETYOUTUBETRANSCRIPT_API_KEY;
    const t = youtubeTranscript();
    await expect(t.execute!({ video: "x" }, ctx)).rejects.toThrow("GETYOUTUBETRANSCRIPT_API_KEY");
    if (saved) process.env.GETYOUTUBETRANSCRIPT_API_KEY = saved;
  });
});

describe("youtubeSearch and youtubeChannelVideos", () => {
  it("maps search args and the continuation token", async () => {
    const client = fakeClient();
    const out = await youtubeSearch({ client }).execute!({ query: "q", type: "channel", pageToken: "p" }, ctx);
    expect(client.search).toHaveBeenCalledWith({ q: "q", type: "channel", pageToken: "p" });
    expect(out).toEqual({ results: [{ title: "x" }], continuationToken: "tok" });
  });

  it("sends only the continuation for later pages and rejects empty input", async () => {
    const client = fakeClient();
    const tool = youtubeChannelVideos({ client });
    await tool.execute!({ channel: "@a", continuation: "c1" }, ctx);
    expect(client.listChannelVideos).toHaveBeenCalledWith({ continuation: "c1" });
    await expect(tool.execute!({}, ctx)).rejects.toThrow("first page");
  });
});

describe("in a generateText tool loop", () => {
  it("lets a model call the transcript tool and use the result", async () => {
    let step = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        step += 1;
        const usage = {
          inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 1, text: 1, reasoning: undefined },
        };
        if (step === 1) {
          return {
            content: [{ type: "tool-call", toolCallId: "c1", toolName: "youtubeTranscript", input: JSON.stringify({ video: "jNQXAC9IVRw", timestamps: true }) }],
            finishReason: { unified: "tool-calls", raw: undefined },
            usage,
            warnings: [],
          };
        }
        return { content: [{ type: "text", text: "summary" }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
      },
    });
    const result = await generateText({
      model,
      prompt: "Summarize this video",
      tools: getYouTubeTranscriptTools({ client: fakeClient() }),
      stopWhen: isStepCount(3),
    });
    const toolResult = result.steps[0].toolResults[0] as { output: { transcript: string } };
    expect(toolResult.output.transcript).toBe("[1:01] All right, so here we are");
    expect(result.text).toBe("summary");
  });
});
