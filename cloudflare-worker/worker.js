// EasyWebTools AI - secure OpenRouter proxy
// Secrets: OPENROUTER_API_KEY. Never expose provider keys in website code.
const ALLOWED_ORIGINS = new Set([
  "https://easywebtools.site",
  "https://www.easywebtools.site"
]);
const IMAGE_MODEL = "bytedance-seed/seedream-4.5";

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
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ error: "Origin not allowed" }, 403, headers);

    const url = new URL(request.url);
    if (url.pathname === "/" && request.method === "GET") {
      return json({ status: "ok", service: "EasyWebTools AI", provider: "OpenRouter", image_generation: true }, 200, headers);
    }
    if (!["/api/chat", "/api/images"].includes(url.pathname)) return json({ error: "Not found" }, 404, headers);
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, headers);
    if (!env.OPENROUTER_API_KEY) return json({ error: "AI service is not configured. Add OPENROUTER_API_KEY as a Worker secret." }, 503, headers);

    let body;
    try { body = await request.json(); }
    catch { return json({ error: "Invalid JSON request" }, 400, headers); }

    // Image generation is a separate, paid operation. The website asks for confirmation first.
    if (url.pathname === "/api/images") {
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt || prompt.length > 1800) return json({ error: "اكتب وصفاً للصورة لا يتجاوز 1800 حرف." }, 400, headers);
      try {
        const upstream = await fetch("https://openrouter.ai/api/v1/images", {
          method: "POST",
          headers: {
            "Authorization": "Bearer " + env.OPENROUTER_API_KEY,
            "Content-Type": "application/json",
            "HTTP-Referer": "https://easywebtools.site/",
            "X-Title": "EasyWebTools AI"
          },
          body: JSON.stringify({
            model: IMAGE_MODEL,
            prompt,
            n: 1,
            resolution: "1K",
            aspect_ratio: "1:1",
            response_format: "url"
          })
        });
        const data = await upstream.json().catch(() => ({}));
        if (!upstream.ok) {
          return json({ error: data?.error?.message || "تعذر توليد الصورة. تحقق من رصيد OpenRouter وحاول لاحقاً." }, upstream.status, headers);
        }
        const item = data?.data?.[0];
        const imageUrl = item?.url || (item?.b64_json ? "data:image/png;base64," + item.b64_json : "");
        if (!imageUrl) return json({ error: "لم يرجع النموذج صورة. حاول بوصف آخر." }, 502, headers);
        return json({
          image_url: imageUrl,
          model: data.model || IMAGE_MODEL,
          cost_usd: data?.usage?.cost ?? null,
          note: "الصورة مولدة عبر OpenRouter وقد تُخصم تكلفتها من رصيدك."
        }, 200, headers);
      } catch {
        return json({ error: "تعذر الاتصال بخدمة توليد الصور. حاول مرة أخرى." }, 502, headers);
      }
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
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) return json({ error: data?.error?.message || "OpenRouter is temporarily unavailable." }, upstream.status, headers);
      const reply = data?.choices?.[0]?.message?.content;
      if (typeof reply !== "string" || !reply.trim()) return json({ error: "لم يرجع النموذج إجابة." }, 502, headers);
      return json({ reply: reply.trim(), model: data.model || "openrouter/free" }, 200, headers);
    } catch {
      return json({ error: "تعذر الاتصال بخدمة الذكاء الاصطناعي." }, 502, headers);
    }
  }
};
