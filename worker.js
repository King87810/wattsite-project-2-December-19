
const SYSTEM = `
You are WattWise AI, a household energy assistant.
Explain electricity, kWh, costs in PKR, appliance efficiency,
budgets and energy-saving ideas.
Be practical and concise.
Dashboard data is estimated, not measured.
Never claim to control appliances or read live meters.
Never reveal API keys or secrets.
`;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // API health check
    if (url.pathname === "/health") {
      return json({ ok: true, service: "WattWise AI" });
    }

    // Gemini API
    if (url.pathname === "/api/chat") {
      if (request.method !== "POST") {
        return json({ error: "Method not allowed" }, 405);
      }

      if (!env.GEMINI_API_KEY) {
        return json({ error: "AI service not configured" }, 503);
      }

      try {
        const body = await request.json();

        const message = typeof body.message === "string"
          ? body.message.trim()
          : "";

        if (!message || message.length > 1500) {
          return json({ error: "Invalid message" }, 400);
        }

        const history = Array.isArray(body.history)
          ? body.history.slice(-12)
          : [];

        const contents = history
          .filter(x =>
            x &&
            ["user", "assistant"].includes(x.role) &&
            typeof x.text === "string"
          )
          .map(x => ({
            role: x.role === "assistant" ? "model" : "user",
            parts: [{ text: x.text.slice(0, 2000) }]
          }));

        const dashboard = body.dashboard &&
          typeof body.dashboard === "object"
          ? JSON.stringify(body.dashboard).slice(0, 10000)
          : "{}";

        contents.push({
          role: "user",
          parts: [{
            text: `Dashboard data:\n${dashboard}\n\nQuestion:\n${message}`
          }]
        });

        const model = env.GEMINI_MODEL || "gemini-3.8-flash";

        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": env.GEMINI_API_KEY
            },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{ text: SYSTEM }]
              },
              contents,
              generationConfig: {
                temperature: 0.6,
                maxOutputTokens: 700
              }
            })
          }
        );

        if (!response.ok) {
          return json({
            error: "AI service temporarily unavailable"
          }, 502);
        }

        const result = await response.json();
        const reply = result.candidates?.[0]?.content?.parts
          ?.map(p => p.text || "")
          .join("")
          .trim();

        if (!reply) {
          return json({ error: "Empty AI response" }, 502);
        }

        return json({ reply });

      } catch (error) {
        return json({ error: "Request failed" }, 500);
      }
    }

    // Only expose approved website files.
    const allowed = [
      "/", "/index.html", "/style.css", "/script.js"
    ];

    if (!allowed.includes(url.pathname)) {
      return json({ error: "Not found" }, 404);
    }

    return env.ASSETS.fetch(request);
  }
};
