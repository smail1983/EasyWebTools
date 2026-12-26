# EasyWebTools AI setup

## Required secret
- Keep `OPENROUTER_API_KEY` only in Cloudflare Worker → Settings → Variables and Secrets → Secret.
- Never paste the key into GitHub, the website HTML, or a public message.

## Deploy / update the Worker
1. Open Cloudflare → Workers & Pages → `easywebtools-ai-api`.
2. Open the code editor and replace the Worker code with `cloudflare-worker/worker.js` from this branch.
3. Save and deploy. Keep the existing `OPENROUTER_API_KEY` secret; no second API key is needed.
4. Test the root URL. It should return JSON with `"status":"ok"`.

## Chat
The website sends chat requests to `/api/chat`. The free router is `openrouter/free`; free model availability and limits can change.

## Image generation
- The website sends image requests to `/api/images`.
- The Worker uses `bytedance-seed/seedream-4.5` through OpenRouter's Images API and requests one 1K square image.
- Image generation is paid. The website shows a confirmation warning before each image request. The actual charge depends on the model/provider pricing and is returned as `usage.cost` when available.
- No image is generated until the visitor confirms in the browser.
- Check the current image model price and your OpenRouter balance before using this feature. OpenRouter documents the endpoint at https://openrouter.ai/docs/guides/overview/multimodal/image-generation and current models at https://openrouter.ai/collections/image-models.

## Important
- Keep the Worker restricted to the EasyWebTools origins.
- The API key remains server-side in the Worker secret.
- Add Cloudflare rate limiting / abuse protection before promoting the image feature publicly. A public endpoint can otherwise be abused and consume the account balance.
- Do not advertise image generation as free.
