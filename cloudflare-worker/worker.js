// EasyWebTools AI - secure chat and opt-in image generation proxy
// Secrets: OPENROUTER_API_KEY (chat + OpenRouter images), OPENAI_API_KEY, GEMINI_API_KEY.
const ALLOWED_ORIGINS = new Set([
  "https://easywebtools.site",
  "https://www.easywebtools.site"
]);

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
async function upstreamJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data?.error?.message || data?.error || data?.message;
    throw new Error(typeof message === "string" ? message : `تعذر إكمال الطلب (HTTP ${response.status}).`);
  }
  return data;
}
async function generateImage(provider, prompt, env) {
  if (provider === "openai") {
    if (!env.OPENAI_API_KEY) throw new Error("محرك OpenAI غير مفعّل بعد. أضف OPENAI_API_KEY في Cloudflare Secrets.");
    const response = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { "Authorization": "Bearer " + env.OPENAI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gpt-image-2.5-flare", prompt, size: "1024x1024", quality: "medium", n: 1 })
    });
    const data = await upstreamJson(response);
    const image = data?.data?.[0]?.b64_json;
    if (!image) throw new Error("لم يرجع OpenAI بيانات الصورة.");
    return { image, mimeType: "image/png", provider: "OpenAI" };
  }
  if (provider === "gemini") {
    if (!env.GEMINI_API_KEY) throw new Error("محرك Gemini غير مفعّل بعد. أضف GEMINI_API_KEY في Cloudflare Secrets.");
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent", {
      method: "POST",
      headers: { "x-goog-api-key": env.GEMINI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ["IMAGE"] }
      })
    });
    const data = await upstreamJson(response);
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const imagePart = parts.find(part => part.inlineData?.data || part.inline_data?.data);
    const image = imagePart?.inlineData?.data || imagePart?.inline_data?.data;
    if (!image) throw new Error("لم يرجع Gemini صورة. تحقق من صلاحية المفتاح أو جرّب وصفاً آخر.");
    return { image, mimeType: imagePart.inlineData?.mimeType || imagePart.inline_data?.mime_type || "image/png", provider: "Gemini" };
  }
  if (provider === "openrouter") {
    if (!env.OPENROUTER_API_KEY) throw new Error("محرك OpenRouter غير مفعّل بعد. أضف OPENROUTER_API_KEY في Cloudflare Secrets.");
    const response = await fetch("https://openrouter.ai/api/v1/images", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + env.OPENROUTER_API_KEY,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://easywebtools.site/",
        "X-Title": "EasyWebTools AI"
      },
      body: JSON.stringify({
        model: "openai/gpt-image-2.6-flare",
        prompt,
        response_format: "b64_json"
      })
    });
    const data = await upstreamJson(response);
    const image = data?.data?.[0]?.b64_json;
    if (image) return { image, mimeType: data.data[0].media_type || "image/png", provider: "OpenRouter" };
    const imageUrl = data?.data?.[0]?.url;
    if (imageUrl) return { image: imageUrl, mimeType: data.data[0].media_type || "image/png", provider: "OpenRouter" };
    throw new Error("لم يرجع OpenRouter صورة.");
  }
  throw new Error("محرك الصور المختار غير معروف.");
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
        version: "chat-gemini-gpt-2026-12-30-v2",
        provider: "Gemini",
        chat: true,
        fallbackProvider: "OpenAI",
        imageGeneration: true,
        imageProviders: ["openai", "gemini", "openrouter"]
      }, 200, headers);
    }
    if (!["/api/chat", "/api/image"].includes(url.pathname)) return json({ error: "Not found" }, 404, headers);
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, headers);

    let body;
    try { body = await request.json(); }
    catch { return json({ error: "Invalid JSON request" }, 400, headers); }

    if (url.pathname === "/api/image") {
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      const provider = body.provider;
      if (!prompt || prompt.length > 3000) return json({ error: "اكتب وصفاً للصورة لا يتجاوز 3000 حرف." }, 400, headers);
      try {
        const result = await generateImage(provider, prompt, env);
        return json(result, 200, headers);
      } catch (error) {
        return json({ error: error.message || "تعذر توليد الصورة." }, 502, headers);
      }
    }

    if (!env.GEMINI_API_KEY && !env.OPENAI_API_KEY) {
      return json({ error: "لم يتم إعداد مفاتيح Gemini أو OpenAI في Cloudflare Secrets." }, 503, headers);
    }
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

    const failures = [];
    const REQUEST_TIMEOUT_MS = 120000;
    // Gemini is primary; OpenAI is the fallback. Keys remain server-side.
    if (env.GEMINI_API_KEY) {
      try {
        const contents = messages.map(item => ({
          role: item.role === "assistant" ? "model" : "user",
          parts: [{ text: item.content }]
        }));
        const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent", {
          method: "POST",
          headers: { "x-goog-api-key": env.GEMINI_API_KEY, "Content-Type": "application/json" },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: "You are EasyWebTools AI, a helpful assistant. Reply in the language used by the user, especially Arabic when they write Arabic. Be accurate, concise, safe, and transparent when uncertain." }] },
            contents,
            generationConfig: { maxOutputTokens: 2200, temperature: 0.7 }
          })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.error?.message || `Gemini HTTP ${response.status}`);
        const candidate = data?.candidates?.[0];
        const finishReason = candidate?.finishReason || candidate?.finish_reason || "UNKNOWN";
        const reply = (candidate?.content?.parts || []).map(part => part.text || "").join("").trim();
        console.log("Gemini finishReason:", finishReason);
        if (!reply) throw new Error("Gemini لم يُرجع إجابة نصية.");
        const truncated = ["MAX_TOKENS", "LENGTH"].includes(String(finishReason).toUpperCase());
        return json({ reply, provider: "Gemini", model: "gemini-3.8-flash", finishReason, truncated }, 200, headers);
      } catch (error) {
        failures.push("Gemini: " + (error.name === "TimeoutError" ? "انتهت مهلة الاتصال بعد 120 ثانية" : (error.message || "تعذر الاتصال")));
      }
    }

    if (env.OPENAI_API_KEY) {
      try {
        const response = await fetch("https://api.openai.com/v1/responses", {
          method: "POST",
          headers: { "Authorization": "Bearer " + env.OPENAI_API_KEY, "Content-Type": "application/json" },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          body: JSON.stringify({
            model: "gpt-6-luna",
            instructions: "You are EasyWebTools AI, a helpful assistant. Reply in the language used by the user, especially Arabic when they write Arabic. Be accurate, concise, safe, and transparent when uncertain.",
            input: messages.map(item => ({ role: item.role, content: item.content })),
            max_output_tokens: 2200
          })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const detail = data?.error?.message || data?.message || `HTTP ${response.status}`;
          throw new Error(String(detail));
        }
        const reply = (data?.output || [])
          .filter(item => item.type === "message")
          .flatMap(item => item.content || [])
          .filter(part => part.type === "output_text" && typeof part.text === "string")
          .map(part => part.text)
          .join("\n").trim() || (typeof data.output_text === "string" ? data.output_text.trim() : "");
        const finishReason = data?.incomplete_details?.reason || data?.status || "completed";
        console.log("OpenAI finishReason:", finishReason);
        if (!reply) throw new Error("OpenAI لم يُرجع نصاً. تحقق من رصيد API وصلاحية النموذج.");
        const truncated = data?.status === "incomplete" &&
          ["max_output_tokens", "max_tokens"].includes(String(data?.incomplete_details?.reason || "").toLowerCase());
        return json({ reply, provider: "OpenAI", model: data.model || "gpt-6-luna", finishReason, truncated }, 200, headers);
      } catch (error) {
        failures.push("GPT: " + (error.name === "TimeoutError" ? "انتهت مهلة الاتصال بعد 120 ثانية" : (error.message || "تعذر الاتصال")));
      }
    }

    return json({
      error: "تعذر الحصول على إجابة. " + failures.join(" | "),
      retryable: true
    }, 502, headers);
  }
};
