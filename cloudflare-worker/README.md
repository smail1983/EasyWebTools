# EasyWebTools AI — chat + opt-in image generation

## Cloudflare Worker secrets
Add these as **Secrets** under Cloudflare Worker → Settings → Variables and Secrets. Never put API keys in GitHub, HTML, or browser JavaScript.

- `OPENROUTER_API_KEY` — required for text chat and OpenRouter image generation.
- `OPENAI_API_KEY` — optional; required only when visitors choose OpenAI images.
- `GEMINI_API_KEY` — optional; required only when visitors choose Gemini images.

Keep the existing `OPENROUTER_API_KEY` unchanged. Unconfigured image providers return a clear error and do not affect text chat.

## Deploy / update the Worker
1. Open Cloudflare → Workers & Pages → `easywebtools-ai-api`.
2. Open Edit code and replace the Worker code with `cloudflare-worker/worker.js` from this branch.
3. Save and Deploy.
4. Test the Worker root URL; it should return JSON containing `"status":"ok"`, `"chat":true`, and the supported image providers.

## Website behavior
- Text chat continues through `POST /api/chat` using OpenRouter's `openrouter/free` router.
- Image generation is **off by default**. A visitor must explicitly activate “طلب توليد صورة”, choose a provider, enter a prompt, and submit.
- Image requests go to `POST /api/image`; the Worker supports OpenAI, Gemini, and OpenRouter.
- Images are returned into the conversation UI. This initial version generates a new image from a prompt; image editing using an uploaded/reference image is not included yet.
- Provider models and availability can change. Image generation may incur provider charges; OpenRouter does not guarantee free image models.

## Current image models / endpoints
- OpenAI: Images API, `gpt-image-2.5-flare`.
- Gemini: GenerateContent API, `gemini-2.5-flash-image`.
- OpenRouter: Images API, `openai/gpt-image-2.6-flare`.

## Security notes
- The Worker only allows requests from `https://easywebtools.site` and `https://www.easywebtools.site`.
- All provider keys remain server-side as Cloudflare Worker Secrets.
- The public endpoints should have Cloudflare rate limiting / abuse protection before promotion. Image requests can cost money, so set provider spending limits where available.
