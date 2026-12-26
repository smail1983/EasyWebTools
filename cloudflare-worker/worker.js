// EasyWebTools AI - secure OpenRouter proxy
// Store OPENROUTER_API_KEY only as a Cloudflare Worker secret.
const ALLOWED_ORIGINS = new Set([
  "https://easywebtools.site",
  "https://www.easywebtools.site"
]);

function response(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8" }
  });
}

function cors(origin) {
  const allowedOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://easywebtools.site";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = cors(origin);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }
    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return response({ error: "Origin not allowed" }, 403, headers);
    }

    const url = new URL(request.url);
    if (url.pathname === "/" && request.method === "GET") {
      return response({ status: "ok", service: "EasyWebTools AI", provider: "OpenRouter" }, 200, headers);
    }
    if (url.pathname !== "/api/chat") {
      return response({ error: "Not found" }, 404, headers);
    }
    if (request.method !== "POST") {
      return response({ error: "Method not allowed" }, 405, headers);
    }
    if (!env.OPENROUTER_API_KEY) {
      return response({ error: "AI service is not configured. Add OPENROUTER_API_KEY in Worker secrets." }, 503, headers);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return response({ error: "Invalid JSON request" }, 400, headers);
    }

    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 12) {
      return response({ error: "Conversation must contain between 1 and 12 messages." }, 400, headers);
    }

    const messages = [];
    for (const item of body.messages) {
      if (!item || !["user", "assistant"].includes(item.role) ||
          typeof item.content !== "string" || !item.content.trim() ||
          item.content.length > 4000) {
        return response({ error: "Invalid message format or message too long." }, 400, headers);
      }
      messages.push({ role: item.role, content: item.content.trim() });
    }

    if (messages[0].role !== "user" || messages[messages.length - 1].role !== "user") {
      return response({ error: "Conversation must start and end with a user message." }, 400, headers);
    }
    for (let i = 1; i < messages.length; i++) {
      if (messages[i].role === messages[i - 1].role) {
        return response({ error: "Invalid conversation order. Start a new chat and try again." }, 400, headers);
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
          messages: [
            {
              role: "system",
              content: "You are EasyWebTools AI, a helpful assistant. Reply in the language used by the user, especially Arabic when they write Arabic. Be accurate, concise, safe, and transparent when uncertain."
            },
            ...messages
          ],
          max_tokens: 900,
          temperature: 0.7
        })
      });

      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const message = data?.error?.message || "OpenRouter is temporarily unavailable. Please try again.";
        return response({ error: message }, upstream.status, headers);
      }

      const reply = data?.choices?.[0]?.message?.content;
      if (typeof reply !== "string" || !reply.trim()) {
        return response({ error: "The AI model returned an empty response. Please try again." }, 502, headers);
      }

      return response({ reply: reply.trim(), model: data.model || "openrouter/free" }, 200, headers);
    } catch {
      return response({ error: "Could not reach OpenRouter. Check your connection and try again." }, 502, headers);
    }
  }
};
