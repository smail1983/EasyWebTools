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
    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 6) {
      return json({ error: "يجب أن تحتوي المحادثة على رسالة واحدة إلى 6 رسائل." }, 400, headers);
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
    const providers = [];
    if (env.GEMINI_API_KEY) providers.push("Gemini");
    if (env.OPENAI_API_KEY) providers.push("OpenAI");

    async function* providerDeltas(provider, signal) {
      let url, payload, requestHeaders = { "Content-Type": "application/json" };
      if (provider === "Gemini") {
        url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse";
        requestHeaders["x-goog-api-key"] = env.GEMINI_API_KEY;
        payload = {
          systemInstruction: { parts: [{ text: "You are EasyWebTools AI, a helpful assistant. Reply in the language used by the user, especially Arabic when they write Arabic. Be accurate, concise, safe, and transparent when uncertain." }] },
          contents: messages.map(item => ({ role: item.role === "assistant" ? "model" : "user", parts: [{ text: item.content }] })),
          generationConfig: { maxOutputTokens: 2200, temperature: 0.7 }
        };
      } else {
        url = "https://api.openai.com/v1/responses";
        requestHeaders.Authorization = "Bearer " + env.OPENAI_API_KEY;
        payload = {
          model: "gpt-6-luna",
          instructions: "You are EasyWebTools AI, a helpful assistant. Reply in the language used by the user, especially Arabic when they write Arabic. Be accurate, concise, safe, and transparent when uncertain.",
          input: messages.map(item => ({ role: item.role, content: item.content })),
          max_output_tokens: 2200,
          stream: true
        };
      }
      console.log("[AI diagnostic] provider request started:", provider);
      const response = await fetch(url, { method: "POST", headers: requestHeaders, signal, body: JSON.stringify(payload) });
      console.log("[AI diagnostic] provider HTTP status:", provider, response.status);
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        const upstreamMessage = err?.error?.message || err?.message || "upstream request failed";
        console.error("[AI diagnostic] provider rejected request:", provider, "HTTP", response.status, String(upstreamMessage).slice(0, 300));
        throw new Error(provider + " HTTP " + response.status);
      }
      if (!response.body) throw new Error(provider + " streaming body unavailable");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n"); buffer = lines.pop() || "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const raw = line.slice(5).trim();
            if (!raw || raw === "[DONE]") continue;
            let event; try { event = JSON.parse(raw); } catch { continue; }
            if (provider === "Gemini") {
              const parts = event?.candidates?.[0]?.content?.parts || [];
              for (const part of parts) if (typeof part.text === "string" && part.text) yield { delta: part.text };
              const reason = event?.candidates?.[0]?.finishReason;
              if (reason) yield { meta: { finishReason: reason, truncated: ["MAX_TOKENS", "LENGTH"].includes(String(reason).toUpperCase()) } };
            } else if (event.type === "response.output_text.delta" && typeof event.delta === "string") {
              yield { delta: event.delta };
            } else if (event.type === "response.completed") {
              const reason = event.response?.incomplete_details?.reason || event.response?.status || "completed";
              yield { meta: { finishReason: reason, truncated: event.response?.status === "incomplete" } };
            } else if (event.type === "error" || event.type === "response.failed") {
              throw new Error(event.message || event.error?.message || provider + " stream failed");
            }
          }
        }
      } finally { reader.releaseLock(); }
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = obj => controller.enqueue(encoder.encode("data: " + JSON.stringify(obj) + "\n\n"));
        let selected = null, meta = {}, totalText = "";
        try {
          for (const provider of providers) {
            const aborter = new AbortController();
            const iterator = providerDeltas(provider, aborter.signal)[Symbol.asyncIterator]();
            let first;
            try {
              first = await Promise.race([
                iterator.next(),
                new Promise((_, reject) => setTimeout(() => reject(new Error("لم يبدأ النموذج الرد خلال 15 ثانية.")), 15000))
              ]);
            } catch (error) {
              aborter.abort();
              failures.push(provider + ": " + (error.message || "لم يبدأ الرد"));
              console.error("[AI diagnostic] provider failed before first text:", provider, String(error?.message || error).slice(0, 300));
              try { await iterator.return(); } catch {}
              continue;
            }
            if (first.done || !first.value?.delta) {
              aborter.abort();
              failures.push(provider + ": لم يصل أول نص خلال 15 ثانية.");
              try { await iterator.return(); } catch {}
              continue;
            }
            selected = provider;
            console.log("[AI diagnostic] first text delta received:", provider);
            totalText += first.value.delta; send({ delta: first.value.delta, provider });
            try {
              let item = await iterator.next();
              while (!item.done) {
                if (item.value.delta) { totalText += item.value.delta; send({ delta: item.value.delta, provider }); }
                if (item.value.meta) meta = item.value.meta;
                item = await iterator.next();
              }
            } catch (error) {
              failures.push(provider + ": " + (error.message || "stream interrupted"));
              console.error("[AI diagnostic] provider stream interrupted:", provider, String(error?.message || error).slice(0, 300));
              if (!totalText) continue;
            }
            break;
          }
          if (!selected || !totalText) send({ error: "تعذر الحصول على إجابة. " + failures.join(" | ") });
          else send({ done: true, provider: selected, finishReason: meta.finishReason || "streamed", truncated: !!meta.truncated });
        } catch (error) { send({ error: error.message || "Streaming failed" }); }
        finally { controller.close(); }
      }
    });
    return new Response(stream, { status: 200, headers: { ...headers, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive" } });

    return json({
      error: "تعذر الحصول على إجابة. " + failures.join(" | "),
      retryable: true
    }, 502, headers);
  }
};
