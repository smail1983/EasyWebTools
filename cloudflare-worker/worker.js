// EasyWebTools AI - secure multi-provider image generation + OpenRouter chat
// Cloudflare Worker secrets:
// OPENROUTER_API_KEY (chat + OpenRouter images)
// OPENAI_API_KEY (OpenAI image generation)
// GEMINI_API_KEY (Google Gemini image generation)
const ALLOWED_ORIGINS = new Set([
  "https://easywebtools.site",
  "https://www.easywebtools.site"
]);
const OPENROUTER_IMAGE_MODEL = "bytedance-seed/seedream-4.5";
const OPENAI_IMAGE_MODEL = "gpt-image-2.5-flare";
const GEMINI_IMAGE_MODEL = "gemini-3.1-flash-image";

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8" }
  });
}
function cors(origin) {
  const allowed = ALLOWED_ORIGINS.has(origin) ? origin : "https://easywebtools.site";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}
async function readProviderError(response) {
  const data = await response.json().catch(() => ({}));
  return {
    data,
    message: data?.error?.message || data?.message || data?.error || `Provider request failed (HTTP ${response.status})`
  };
}
async function generateOpenRouter(prompt, env) {
  if (!env.OPENROUTER_API_KEY) throw new Error("مفتاح OpenRouter غير مضاف في Cloudflare.");
  const response = await fetch("https://openrouter.ai/api/v1/images", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + env.OPENROUTER_API_KEY,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://easywebtools.site/",
      "X-Title": "EasyWebTools AI"
    },
    body: JSON.stringify({
      model: OPENROUTER_IMAGE_MODEL,
      prompt,
      n: 1,
      resolution: "1K",
      aspect_ratio: "1:1",
      response_format: "url"
    })
  });
  const { data, message } = await readProviderError(response);
  if (!response.ok) throw new Error(message);
  const item = data?.data?.[0];
  const image = item?.url || (item?.b64_json ? "data:" + (item.media_type || "image/png") + ";base64," + item.b64_json : "");
  if (!image) throw new Error("لم يرجع OpenRouter صورة. حاول بوصف آخر.");
  return { image_url: image, model: data.model || OPENROUTER_IMAGE_MODEL, cost_usd: data?.usage?.cost ?? null };
}
async function generateOpenAI(prompt, env) {
  if (!env.OPENAI_API_KEY) throw new Error("مفتاح OpenAI غير مضاف بعد. أضف OPENAI_API_KEY في Cloudflare Secrets.");
  const response = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + env.OPENAI_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: OPENAI_IMAGE_MODEL,
      prompt,
      size: "1024x1024",
      quality: "medium",
      output_format: "png",
      n: 1
    })
  });
  const { data, message } = await readProviderError(response);
  if (!response.ok) throw new Error(message);
  const item = data?.data?.[0];
  if (!item?.b64_json) throw new Error("لم يرجع OpenAI بيانات الصورة.");
  return { image_url: "data:image/png;base64," + item.b64_json, model: OPENAI_IMAGE_MODEL, cost_usd: null };
}
async function generateGemini(prompt, env) {
  if (!env.GEMINI_API_KEY) throw new Error("مفتاح Gemini غير مضاف بعد. أضف GEMINI_API_KEY في Cloudflare Secrets.");
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: {
      "x-goog-api-key": env.GEMINI_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: GEMINI_IMAGE_MODEL,
      input: prompt
    })
  });
  const { data, message } = await readProviderError(response);
  if (!response.ok) throw new Error(message);
  let image = data?.output_image?.data;
  let mime = data?.output_image?.mime_type || "image/png";
  if (!image && Array.isArray(data?.steps)) {
    for (const step of data.steps) {
      if (step?.type === "model_output" && Array.isArray(step.content)) {
        const block = step.content.find(part => part?.type === "image" && part.data);
        if (block) { image = block.data; mime = block.mime_type || mime; break; }
      }
    }
  }
  if (!image) throw new Error("لم يرجع Gemini صورة. تأكد من صلاحية النموذج والفوترة في Google AI Studio.");
  return { image_url: "data:" + mime + ";base64," + image, model: GEMINI_IMAGE_MODEL, cost_usd: null };
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ error: "Origin not allowed" }, 403, headers);
    const url = new URL(request.url);

    if (url.pathname === "/" && request.method === "GET") {
      return json({
        status: "ok",
        service: "EasyWebTools AI",
        provider: "OpenRouter",
        image_providers: {
          openrouter: Boolean(env.OPENROUTER_API_KEY),
          openai: Boolean(env.OPENAI_API_KEY),
          gemini: Boolean(env.GEMINI_API_KEY)
        }
      }, 200, headers);
    }
    if (url.pathname !== "/api/chat" && url.pathname !== "/api/images") return json({ error: "Not found" }, 404, headers);
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, headers);
    let body;
    try { body = await request.json(); }
    catch { return json({ error: "Invalid JSON request" }, 400, headers); }

    if (url.pathname === "/api/images") {
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      const provider = typeof body.provider === "string" ? body.provider : "openrouter";
      if (!prompt || prompt.length > 1800) return json({ error: "اكتب وصفاً للصورة لا يتجاوز 1800 حرف." }, 400, headers);
      if (!["openrouter", "openai", "gemini"].includes(provider)) return json({ error: "اختيار محرك الصور غير صحيح." }, 400, headers);
      try {
        const result = provider === "openai"
          ? await generateOpenAI(prompt, env)
          : provider === "gemini"
            ? await generateGemini(prompt, env)
            : await generateOpenRouter(prompt, env);
        return json({ ...result, provider }, 200, headers);
      } catch (error) {
        return json({ error: error?.message || "تعذر إنشاء الصورة. حاول لاحقاً." }, 502, headers);
      }
    }

    if (!env.OPENROUTER_API_KEY) return json({ error: "مفتاح OpenRouter غير مضاف في Cloudflare Secrets." }, 503, headers);
    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 12) {
      return json({ error: "يجب أن تحتوي المحادثة على رسالة واحدة إلى 12 رسالة." }, 400, headers);
    }
    const messages = [];
    for (const item of body.messages) {
      if (!item || !["user", "assistant"].includes(item.role) ||
          typeof item.content !== "string" || !item.content.trim() || item.content.length > 4000) {
        return json({ error: "صيغة الرسالة غير صحيحة أو الرسالة طويلة جداً." }, 400, headers);
      }
      messages.push({ role: item.role, content: item.content.trim() });
    }
    if (messages[0].role !== "user" || messages[messages.length - 1].role !== "user") {
      return json({ error: "يجب أن تبدأ المحادثة وتنتهي برسالة من المستخدم." }, 400, headers);
    }
    for (let i = 1; i < messages.length; i++) {
      if (messages[i].role === messages[i - 1].role) {
        return json({ error: "ترتيب الرسائل غير صحيح. ابدأ محادثة جديدة." }, 400, headers);
      }
    }
    try {
      const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + env.OPENROUTER_API_KEY,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://easywebtools.site/",
          "X-Title": "EasyWebTools AI"
        },
        body: JSON.stringify({
          model: "openrouter/free",
          messages: [{
            role: "system",
            content: "You are EasyWebTools AI, a helpful assistant. Reply in the language used by the user, especially Arabic when they write Arabic. Be accurate, concise, safe, and transparent when uncertain."
          }, ...messages],
          max_tokens: 900,
          temperature: 0.7
        })
      });
      const { data, message } = await readProviderError(upstream);
      if (!upstream.ok) return json({ error: message }, upstream.status, headers);
      const reply = data?.choices?.[0]?.message?.content;
      if (typeof reply !== "string" || !reply.trim()) return json({ error: "لم يرجع النموذج إجابة." }, 502, headers);
      return json({ reply: reply.trim(), model: data.model || "openrouter/free" }, 200, headers);
    } catch {
      return json({ error: "تعذر الاتصال بخدمة الذكاء الاصطناعي." }, 502, headers);
    }
  }
};
