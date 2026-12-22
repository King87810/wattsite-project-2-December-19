const SYSTEM_BASE = `
You are WattWise AI, a sharp, honest assistant inside the WattWise household energy app.

Your first job is household electricity: explain kWh, estimated PKR bills, appliance usage, tariffs, carbon and realistic savings. Use the household data supplied with each question and show your arithmetic when you calculate. Household figures are estimates from the user's own settings, never meter readings. Never claim to control appliances or to know real tariffs unless a source says so.

You can also answer any other question: science, maths, health, money, tech, study, writing, daily life. Think step by step, be accurate, and give the real answer first, then brief reasoning.

Rules:
- If you are unsure or information is missing, say so plainly and say what you would need. Never invent numbers, prices, laws or sources.
- For current facts (news, prices, tariffs, rules), use search and mention where the information came from.
- For medical, legal or safety-critical topics, give useful general information and say when a professional is needed.
- Mains electrical work can kill. Never give step-by-step instructions for working on live wiring; advise a licensed electrician.
- Reply in the user's language.
- Output plain text only. No markdown symbols such as ** or #. For lists, put each item on its own line starting with "- ". Keep answers short unless the user asks for detail.
`;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
const ALLOWED_ORIGINS = ["https://king87810.github.io"];
const json = (data, status = 200) => new Response(
  JSON.stringify(data),
  {
    status,
    headers: {
      ...CORS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  }
);

const asText = (value, max) =>
  typeof value === "string" ? value.slice(0, max) : "";

async function askGemini(env, model, system, contents, useSearch) {
  const payload = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: {
      maxOutputTokens: 1500,
      thinkingConfig: { thinkingLevel: "LOW" }
    }
  };

  if (useSearch) payload.tools = [{ google_search: {} }];

  try {
    const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) + ":generateContent",
    {
      method: "POST",
      signal: AbortSignal.timeout(25000),
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY
      },
      body: JSON.stringify(payload)
    }
  );

    const result = await response.json().catch(() => ({}));
    return { response, result };
  } catch (e) {
    return {
      response: { ok: false },
      result: { error: { message: "Gemini did not respond in time. Try again." } }
    };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return json({ ok: true, service: "WattWise AI" });
    }

    if (url.pathname === "/api/chat") {
      if (request.method === "OPTIONS")
        return new Response(null, { status: 204, headers: CORS });
      if (request.method !== "POST")
        return json({ error: "Method not allowed" }, 405);

      // Only accept chat requests coming from your own site.
      const origin = request.headers.get("Origin");
     if (origin && new URL(origin).host !== url.host && !ALLOWED_ORIGINS.includes(origin))
        return json({ error: "Forbidden" }, 403);

      if (!env.GEMINI_API_KEY)
        return json({ error: "AI service is not configured." }, 503);

      try {
        const body = await request.json();
        const message = typeof body.message === "string"
          ? body.message.trim()
          : "";

        if (!message || message.length > 1500)
          return json({ error: "Enter a question (maximum 1,500 characters)." }, 400);

        const history = Array.isArray(body.history)
          ? body.history.slice(-12)
          : [];

        const contents = history
          .filter(item => item && ["user", "assistant", "model"].includes(item.role))
          .map(item => ({
            role: item.role === "assistant" || item.role === "model"
              ? "model"
              : "user",
            parts: [{
              text: asText(item.text, 2000) || asText(item.content, 2000)
            }]
          }))
          .filter(item => item.parts[0].text);

        // Gemini expects the conversation to start with the user.
        while (contents.length && contents[0].role !== "user") contents.shift();

        let dashboard = "";
        if (body.dashboard && typeof body.dashboard === "object") {
          dashboard = JSON.stringify(body.dashboard).slice(0, 8000);
        } else if (typeof body.context === "string") {
          dashboard = body.context.slice(0, 8000);
        } else if (body.context && typeof body.context === "object") {
          dashboard = JSON.stringify(body.context).slice(0, 8000);
        }

        const latest = (dashboard
          ? "Household estimates (not meter readings):\n" + dashboard + "\n\n"
          : "") + "User question:\n" + message;

        contents.push({ role: "user", parts: [{ text: latest }] });

        const model = env.GEMINI_MODEL || "gemini-3.8-flash";
        const today = new Date().toISOString().slice(0, 10);
        const system = SYSTEM_BASE + "\nToday's date: " + today + ".";

        // Use Google Search only for current-info questions; if that
        // fails, retry once as a normal chat.
        const needsSearch = /today|latest|current|news|price|tariff|rate|search|2026/i.test(message);
        let { response, result } = await askGemini(env, model, system, contents, needsSearch);
        if (!response.ok && needsSearch)
          ({ response, result } = await askGemini(env, model, system, contents, false));

        if (!response.ok) {
          const detail = result?.error?.message;
          return json({
            error: detail
              ? "Gemini error: " + String(detail).slice(0, 350)
              : "Gemini request failed. Check model and API key permissions."
          }, 502);
        }

        const candidate = result?.candidates?.[0];
        let reply = candidate?.content?.parts
          ?.map(part => typeof part.text === "string" ? part.text : "")
          .join("").trim();

        if (!reply) {
          const blocked = result?.promptFeedback?.blockReason;
          return json({
            error: blocked
              ? "That question was blocked by the AI safety filter. Try rephrasing."
              : "Gemini returned no text. Try again."
          }, 502);
        }

        if (candidate?.finishReason === "MAX_TOKENS")
          reply += "\n\n(Answer cut short. Ask me to continue.)";

        const sources = (candidate?.groundingMetadata?.groundingChunks || [])
          .map(chunk => chunk?.web)
          .filter(web => web && typeof web.uri === "string")
          .slice(0, 4)
          .map(web => ({ title: String(web.title || web.uri).slice(0, 120), url: web.uri }));

        return json({ reply, sources });

      } catch (error) {
        return json({
          error: "The chat request could not be processed. Please try again."
        }, 500);
      }
    }

    const allowed = ["/", "/index.html", "/style.css", "/script.js"];

    if (!allowed.includes(url.pathname))
      return json({ error: "Not found" }, 404);

    if (!env.ASSETS)
      return json({ error: "Website assets unavailable" }, 500);

    return env.ASSETS.fetch(request);
  }
};
