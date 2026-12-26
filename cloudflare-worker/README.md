# EasyWebTools AI setup

## What is included
- `ai-chat.html`: responsive Arabic chat interface for the existing EasyWebTools domain.
- `cloudflare-worker/worker.js`: server-side proxy. The OpenRouter API key stays in a Cloudflare Worker secret and is never exposed to visitors.

## Connect the free AI model
1. Create a free account at Cloudflare and open Workers & Pages.
2. Create a Worker named, for example, `easywebtools-ai`.
3. Paste the contents of `cloudflare-worker/worker.js` into the Worker editor and deploy it.
4. Create an OpenRouter account and generate an API key. The `openrouter/free` router selects from currently available free models. Free model availability and rate limits can change; OpenRouter currently documents a 50-request daily free limit for accounts that have not purchased credits.
5. In the Worker settings, add a secret named `OPENROUTER_API_KEY` and paste the key value. Never add this key to GitHub or to `ai-chat.html`.
6. Update the `API_URL` constant in `ai-chat.html` with the deployed Worker URL, ending in `/api/chat`.
7. Deploy the updated site and test from `https://easywebtools.site/ai-chat.html`.

## Important
- The chat page is a static GitHub Pages page; it cannot safely hide a provider API key by itself.
- The AI chat will not answer until the Worker is deployed and the secret is configured.
- Keep the Worker endpoint restricted to the EasyWebTools origins. Add Cloudflare rate limiting / abuse protection before promoting it publicly.
- Free model routing can be busy, unavailable, or rate limited. Do not add paid fallback models unless you explicitly want possible charges.
