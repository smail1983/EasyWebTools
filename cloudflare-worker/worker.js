// Cloudflare Worker for EasyWebTools AI using Google Gemini.
// Add GEMINI_API_KEY as a Cloudflare Worker secret. Never put the key in website code.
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
    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return Response.json({ error: "Origin not allowed" }, { status: 403, headers });
    }

    const url = new URL(request.url);
    if (url.pathname !== "/api/chat") return Response.json({ error: "Not found" }, { status: 404, headers });
    if (request.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers });
    if (!env.GEMINI_API_KEY) return Response.json({ error: "Gemini API is not configured. Add GEMINI_API_KEY in Worker secrets." }, { status: 503, headers });

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid JSON" }, { status: 400, headers });
    }

    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 12) {
      return Response.json({ error: "Invalid conversation length" }, { status: 400, headers });
    }

    let contents;
    try {
      contents = body.messages.map((message) => {
        if (!message || !["user", "assistant"].includes(message.role) || typeof message.content !== "string") {
          throw new Error("Invalid message");
        }
        if (message.content.length > 4000) throw new Error("Message too long");
        return {
          role: message.role === "assistant" ? "model" : "user",
          parts: [{ text: message.content }]
        };
      });
    } catch (error) {
      return Response.json({ error: error.message }, { status: 400, headers });
    }

    if (contents[contents.length - 1].role !== "user") {
      return Response.json({ error: "Last message must be from the user" }, { status: 400, headers });
    }

    const models = ["gemini-3.8-flash", "gemini-3.7-flash"];
    let lastStatus = 503;
    let lastMessage = "Gemini is temporarily busy. Please try again in a moment.";

    for (const model of models) {
      try {
        const upstream = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: {
              "x-goog-api-key": env.GEMINI_API_KEY,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{
                  text: "You are EasyWebTools AI, a helpful assistant. Reply in the language used by the user, especially Arabic when the user writes Arabic. Be accurate, concise, and transparent when uncertain."
                }]
              },
              contents,
              generationConfig: {
                maxOutputTokens: 900,
                temperature: 0.7
              }
            })
          }
        );

        const data = await upstream.json().catch(() => ({}));
        if (upstream.ok) {
          const reply = data?.candidates?.[0]?.content?.parts
            ?.map((part) => part.text || "")
            .join("")
            .trim();

          if (reply) return Response.json({ reply, model }, { headers });
          lastStatus = 502;
          lastMessage = "Gemini returned an empty response. Please try again.";
          continue;
        }

        lastStatus = upstream.status;
        lastMessage = data?.error?.message || "Gemini is temporarily unavailable.";

        // Retry on another supported Flash model for temporary overload/rate limits.
        if (![408, 429, 500, 502, 503, 504].includes(upstream.status)) {
          return Response.json({ error: lastMessage }, { status: upstream.status, headers });
        }
      } catch {
        lastStatus = 502;
        lastMessage = "Could not reach Gemini. Please try again.";
      }
    }

    return Response.json({
      error: "المساعد مشغول حالياً. حاول مرة أخرى بعد قليل.",
      details: lastMessage
    }, { status: lastStatus >= 400 && lastStatus <= 599 ? lastStatus : 503, headers }); catch {
      return Response.json({ error: "Could not reach the Gemini API. Please try again." }, { status: 502, headers });
    }
  }
};
