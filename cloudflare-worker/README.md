# EasyWebTools AI — chat + opt-in image generation

## Cloudflare Worker secrets
Add these as **Secrets** under Cloudflare Worker → Settings → Variables and Secrets. Never put API keys in GitHub, HTML, or browser JavaScript.

- `GEMINI_API_KEY` — primary provider for text chat and available for Gemini image generation.
- `OPENAI_API_KEY` — automatic fallback for text chat and available for OpenAI image generation.
- `OPENROUTER_API_KEY` — retained only for optional OpenRouter image generation; it is no longer used for text chat.

Keep all configured secrets server-side. Text chat tries Gemini first and automatically falls back to OpenAI GPT if Gemini is unavailable or returns an error.

## Deploy / update the Worker
1. Open Cloudflare → Workers & Pages → `easywebtools-ai-api`.
2. Open Edit code and replace the Worker code with `cloudflare-worker/worker.js` from this branch.
3. Save and Deploy.
4. Test the Worker root URL; it should return JSON containing `"status":"ok"`, `"chat":true`, and the supported image providers.

## Website behavior
- Text chat uses `POST /api/chat`: Gemini (`gemini-3.8-flash`) is primary, with automatic OpenAI GPT (`gpt-6-luna`) fallback.
- Image generation is **off by default**. A visitor must explicitly activate “طلب توليد صورة”, choose a provider, enter a prompt, and submit.
- Image requests go to `POST /api/image`; the Worker supports OpenAI, Gemini, and OpenRouter.
- Images are returned into the conversation UI. This initial version generates a new image from a prompt; image editing using an uploaded/reference image is not included yet.
- Provider models and availability can change. Image generation may incur provider charges; OpenRouter does not guarantee free image models.

## Current chat and image models / endpoints
- Chat primary: Gemini `gemini-3.8-flash` via Gemini API.
- Chat fallback: OpenAI `gpt-6-luna` via Responses API.
- Both chat providers request up to 2,200 output tokens. The Worker applies a 120-second upstream timeout and returns finish/truncation metadata; the page displays an “أكمل” action when the provider reports a token limit.
- Failed requests show a clear error and an “إعادة المحاولة” button. API keys stay in Cloudflare Worker Secrets, never in browser code.
- Responses are currently buffered (not streamed) so the Worker can fall back between providers and return consistent completion metadata.

## Current image models / endpoints
- OpenAI: Images API, `gpt-image-2.5-flare`.
- Gemini: GenerateContent API, `gemini-2.5-flash-image`.
- OpenRouter: Images API, `openai/gpt-image-2.6-flare`.

## Security notes
- The Worker only allows requests from `https://easywebtools.site` and `https://www.easywebtools.site`.
- All provider keys remain server-side as Cloudflare Worker Secrets.
- The public endpoints should have Cloudflare rate limiting / abuse protection before promotion. Image requests can cost money, so set provider spending limits where available.
