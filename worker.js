const SYSTEM = `
You are WattWise AI, a practical household electricity advisor.
Use household data supplied with each question.
Explain kWh, estimated PKR bills, appliance usage and realistic energy savings.
Never claim estimates are meter readings or that you control appliances.
Be concise, clear, and honest when information is missing.
`;

const json = (data, status = 200) => new Response(
  JSON.stringify(data),
  {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  }
);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return json({ ok: true, service: "WattWise AI" });
    }

    if (url.pathname === "/api/chat") {
      if (request.method !== "POST")
        return json({ error: "Method not allowed" }, 405);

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
          ? body.history.slice(-10)
          : [];

        const contents = history
          .filter(item => item && ["user", "assistant", "model"].includes(item.role))
          .map(item => {
            const value = typeof item.text === "string"
              ? item.text
              : typeof item.content === "string"
                ? item.content
                : "";

            return {
              role: item.role === "assistant" || item.role === "model"
                ? "model"
                : "user",
              parts: [{ text: value.slice(0, 2000) }]
            };
          })
          .filter(item => item.parts[0].text);
                let dashboard = ""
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

        contents.push({
          role: "user",
          parts: [{ text: latest }]
        });

        const model = env.GEMINI_MODEL || "gemini-3.8-flash";

        const response = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/models/" +
            encodeURIComponent(model) + ":generateContent",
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
              generationConfig: {thinkingConfig: { thinkingLevel: "LOW" },
                maxOutputTokens: 700
              }
            })
          }
        );

        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
          const detail = result?.error?.message;
          return json({
            error: detail
              ? "Gemini error: " + String(detail).slice(0, 350)
              : "Gemini request failed. Check model and API key permissions."
          }, 502);
        }

        const reply = result?.candidates?.[0]?.content?.parts
          ?.map(part => typeof part.text === "string" ? part.text : "")
          .join("").trim();

        if (!reply)
          return json({ error: "Gemini returned no text. Try again." }, 502);

        return json({ reply });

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
