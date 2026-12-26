# EasyWebTools AI setup

## Cloudflare Worker secrets

Add these under **Workers & Pages → easywebtools-ai-api → Settings → Variables and Secrets → Add → Secret**:

| Secret name | Used for | Required |
|---|---|---|
| `OPENROUTER_API_KEY` | Existing chat + OpenRouter image generation | Yes (chat) |
| `OPENAI_API_KEY` | OpenAI image generation | Optional |
| `GEMINI_API_KEY` | Google Gemini image generation | Optional |

Paste each provider's API key as a Secret value. Never put keys in GitHub, HTML, JavaScript in the browser, screenshots, or public messages. Do not delete the existing `OPENROUTER_API_KEY`.

## Deploy / update the Worker

1. Open Cloudflare → Workers & Pages → `easywebtools-ai-api`.
2. Open the code editor and replace the Worker code with `cloudflare-worker/worker.js` from this branch.
3. Save and deploy. Keep existing secrets and add the optional keys above.
4. Open the Worker root URL. The JSON response reports which image providers have secrets configured (true/false); it never returns the secrets.
5. Open `https://easywebtools.site/ai-chat.html`. The image provider selector disables providers whose secret is not configured.

## Chat

The website sends chat requests to `/api/chat`. The free router is `openrouter/free`; free model availability and limits can change. Chat still uses the existing OpenRouter secret.

## Image generation providers

The website sends requests to `/api/images` with a provider choice:

- **OpenRouter:** `bytedance-seed/seedream-4.5` via `POST https://openrouter.ai/api/v1/images`.
- **OpenAI:** `gpt-image-2.5-flare` via `POST https://api.openai.com/v1/images/generations`.
- **Gemini:** `gemini-3.1-flash-image` via the Gemini Interactions API.

The page asks for confirmation before sending each image request. This confirmation is not a spending limit: the selected provider may charge for generation. OpenAI API billing is separate from a ChatGPT subscription. Gemini image-model access may require a paid/billed Google project. OpenRouter image models are not necessarily free; its free-image-model list can be empty.

Official documentation:
- OpenRouter image API: https://openrouter.ai/docs/guides/overview/multimodal/image-generation
- OpenAI image generation: https://developers.openai.com/api/docs/guides/image-generation
- Gemini image generation: https://ai.google.dev/gemini-api/docs/image-generation

## Security before public launch

- Keep the Worker restricted to the EasyWebTools origins.
- All provider keys remain server-side in Cloudflare Worker secrets.
- Configure Cloudflare rate limiting for `/api/images` before promoting this public feature. The confirmation dialog alone does not prevent automated abuse or unexpected charges.
- Set provider-side spending limits/alerts where available.
- Do not advertise image generation as free.
