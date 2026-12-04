# @tubeagentkit/ai-sdk

YouTube transcript tools for the [Vercel AI SDK](https://ai-sdk.dev), powered by the [GetYouTubeTranscript](https://getyoutubetranscript.com) API. Give any AI SDK model the transcript of a YouTube video (optionally with `[m:ss]` timestamps), YouTube search, and a channel's video list. They also work in [Mastra](https://mastra.ai) agents, which accept AI SDK tools.

The API fetches transcripts on its own servers, so the tools work on Vercel, other serverless platforms and cloud servers without proxies, and without `RequestBlocked` / `IpBlocked` errors.

## Install

```bash
npm install @tubeagentkit/ai-sdk ai zod
```

Get an API key at [getyoutubetranscript.com/dashboard](https://getyoutubetranscript.com/dashboard) (see [pricing](https://getyoutubetranscript.com/pricing) for plans and credits) and set it:

```bash
GETYOUTUBETRANSCRIPT_API_KEY=sk_live_...
```

## Usage

```ts
import { generateText, isStepCount } from 'ai';
import { youtubeTranscript } from '@tubeagentkit/ai-sdk';

const { text } = await generateText({
  model: 'openai/gpt-5-mini',
  prompt: 'Summarize https://youtu.be/jNQXAC9IVRw with timestamps for each key point.',
  tools: {
    youtubeTranscript: youtubeTranscript(),
  },
  stopWhen: isStepCount(3),
});

console.log(text);
```

All three tools at once:

```ts
import { getYouTubeTranscriptTools } from '@tubeagentkit/ai-sdk';

const result = await generateText({
  model: 'openai/gpt-5-mini',
  prompt: 'Find a recent talk about vector databases and summarize it.',
  tools: getYouTubeTranscriptTools(),
  stopWhen: isStepCount(5),
});
```

## Tools

| Factory | Input | Output |
| --- | --- | --- |
| `youtubeTranscript()` | `video` (URL or ID), `language?`, `timestamps?` | `{ videoId, title, channel, language, wordCount, transcript }`. With `timestamps: true`, `transcript` is one `[m:ss] text` line per caption. |
| `youtubeSearch()` | `query`, `type?` (`video` or `channel`), `pageToken?` | `{ results, continuationToken }` |
| `youtubeChannelVideos()` | `channel?` (@handle, URL or ID), `continuation?` | `{ videos, hasMore, continuationToken }`, newest first |
| `getYouTubeTranscriptTools()` | | `{ youtubeTranscript, youtubeSearch, youtubeChannelVideos }` |

Every factory takes `{ apiKey }` (defaults to `GETYOUTUBETRANSCRIPT_API_KEY`). The key is read when a tool first runs, so building the tools never throws. API errors (no captions, invalid video, out of credits) are thrown with the API's own message, which the AI SDK passes back to the model as a tool error.

## Mastra

Mastra (1.x) agents accept AI SDK tools directly:

```ts
import { Agent } from '@mastra/core/agent';
import { getYouTubeTranscriptTools } from '@tubeagentkit/ai-sdk';

export const videoAgent = new Agent({
  name: 'video-researcher',
  instructions: 'You summarize YouTube videos and cite [m:ss] timestamps.',
  model: 'openai/gpt-5-mini',
  tools: getYouTubeTranscriptTools(),
});
```

## Pricing

Each transcript, search or channel page uses one credit from your GetYouTubeTranscript account. Failed requests are not charged.

## Links

- [GetYouTubeTranscript API docs](https://getyoutubetranscript.com/docs)
- [Node.js SDK](https://www.npmjs.com/package/@tubeagentkit/getyoutubetranscript) (this package is built on it)
- License: MIT
