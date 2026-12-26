// Cloudflare Worker for EasyWebTools AI
// Add OPENROUTER_API_KEY as a Worker secret. Never put the key in the website code.
const ALLOWED_ORIGINS = new Set(["https://easywebtools.site", "https://www.easywebtools.site"]);
function cors(origin) {
  const allowed = ALLOWED_ORIGINS.has(origin) ? origin : "https://easywebtools.site";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (origin && !ALLOWED_ORIGINS.has(origin)) return Response.json({ error: "Origin not allowed" }, { status: 403, headers });
    if (new URL(request.url).pathname !== "/api/chat") return Response.json({ error: "Not found" }, { status: 404, headers });
    if (request.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers });
    if (!env.OPENROUTER_API_KEY) return Response.json({ error: "AI service is not configured" }, { status: 503, headers });
    let body;
    try { body = await request.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400, headers }); }
    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 12) {
      return Response.json({ error: "Invalid conversation length" }, { status: 400, headers });
    }
    const messages = body.messages.map(m => {
      if (!m || !["user", "assistant"].includes(m.role) || typeof m.content !== "string") throw new Error("Invalid message");
      if (m.content.length > 4000) throw new Error("Message too long");
      return { role: m.role, content: m.content };
    });
    if (messages[messages.length - 1].role !== "user") return Response.json({ error: "Last message must be from the user" }, { status: 400, headers });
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
          messages: [{ role: "system", content: "You are EasyWebTools AI, a helpful assistant. Reply in the language used by the user. Be accurate, concise, and transparent when uncertain." }, ...messages],
          max_tokens: 900,
          temperature: 0.7
        })
      });
      const data = await upstream.json();
      if (!upstream.ok) return Response.json({ error: data?.error?.message || "AI provider temporarily unavailable" }, { status: upstream.status, headers });
      const reply = data?.choices?.[0]?.message?.content;
      if (typeof reply !== "string" || !reply.trim()) return Response.json({ error: "The model returned an empty response" }, { status: 502, headers });
      return Response.json({ reply, model: data.model || "openrouter/free" }, { headers });
    } catch (error) {
      return Response.json({ error: "Could not reach the AI provider" }, { status: 502, headers });
    }
  }
};
