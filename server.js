
import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { GoogleGenAI } from "@google/genai";

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

if (!API_KEY) {
  console.error("Missing GEMINI_API_KEY.");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: API_KEY });

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map(x => x.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Origin not allowed"));
  }
}));

app.use(express.json({ limit: "30kb" }));

app.use("/api/chat", rateLimit({
  windowMs: 60000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false
}));

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "WattWise Gemini API" });
});

app.post("/api/chat", async (req, res) => {
  try {
    const message = typeof req.body?.message === "string"
      ? req.body.message.trim()
      : "";

    if (!message || message.length > 1500) {
      return res.status(400).json({
        error: "Enter a message between 1 and 1,500 characters."
      });
    }

    const history = Array.isArray(req.body?.history)
      ? req.body.history.slice(-12)
      : [];

    const safeHistory = history
      .filter(x =>
        x &&
        ["user", "assistant"].includes(x.role) &&
        typeof x.content === "string"
      )
      .map(x => ({
        role: x.role === "assistant" ? "model" : "user",
        parts: [{ text: x.content.slice(0, 2000) }]
      }));

    const dashboard = req.body?.dashboard &&
      typeof req.body.dashboard === "object"
      ? JSON.stringify(req.body.dashboard).slice(0, 10000)
      : "{}";

    const systemInstruction = `
You are WattWise AI, the intelligent household energy advisor.

Help users understand electricity consumption, kWh, appliance
efficiency, estimated bills, budgets and energy savings.

Use PKR when discussing Pakistani electricity costs.

Analyse the supplied dashboard information before answering.
Give practical, specific recommendations using the user's data.
Explain calculations and assumptions when useful.

Never claim to control appliances, read a real meter, or access
live household data. All dashboard figures are estimates based
on user-entered information, not actual meter measurements.

Real electricity bills may include slabs, taxes, fixed charges
and adjustments not represented in the dashboard.

Never invent readings or bill details.
Never request or reveal API keys or secrets.
Keep answers clear and useful.
    `.trim();

    const contents = [
      ...safeHistory,
      {
        role: "user",
        parts: [{
          text: `WATTWISE DASHBOARD DATA:
${dashboard}

USER QUESTION:
${message}`
        }]
      }
    ];

    const result = await ai.models.generateContent({
      model: MODEL,
      contents,
      config: {
        systemInstruction,
        temperature: 0.5,
        maxOutputTokens: 700
      }
    });

    const reply = result.text?.trim();

    if (!reply) {
      return res.status(502).json({
        error: "Gemini returned an empty response."
      });
    }

    return res.json({ reply });

  } catch (error) {
    console.error("Gemini error:", error?.message || error);

    return res.status(502).json({
      error: "WattWise AI is temporarily unavailable. Please try again."
    });
  }
});

app.listen(PORT, () => {
  console.log(`WattWise API running on port ${PORT}`);
});
