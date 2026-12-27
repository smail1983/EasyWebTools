# EasyWebTools AI — chat only

## Required Cloudflare Worker secret
- Keep `OPENROUTER_API_KEY` in Cloudflare Worker → Settings → Variables and Secrets → Secret.
- Never put the API key in GitHub, website HTML, or browser JavaScript.

## Deploy / update the Worker
1. Open Cloudflare → Workers & Pages → `easywebtools-ai-api`.
2. Open the code editor and replace the Worker code with `cloudflare-worker/worker.js` from this branch.
3. Save and deploy. Keep the existing `OPENROUTER_API_KEY` secret unchanged.
4. Test the Worker root URL; it should return JSON containing `"status":"ok"` and `"chat":true`.

## Chat
- The website sends chat requests to `/api/chat`.
- The chat uses OpenRouter's `openrouter/free` router. Free model availability and usage limits can change.
- This version intentionally contains no image-generation interface or image-generation API route.

## Security
- The Worker only allows requests from `https://easywebtools.site` and `https://www.easywebtools.site`.
- The API key remains server-side as a Cloudflare Worker secret.
- Consider Cloudflare rate limiting and abuse protection before promoting the public chat endpoint.
