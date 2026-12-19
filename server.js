
import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { GoogleGenAI } from "@google/genai";

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

if (!API_KEY) {
  console.error("Missing GEMINI_API_KEY environment variable.");
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: API_KEY });

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",").map(x => x.trim()).filter(Boolean);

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
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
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
        error: "Please enter a message between 1 and 1,500 characters."
      });
    }

    const history = Array.isArray(req.body?.history)
      ? req.body.history.slice(-12)
      : [];

    const safeHistory = history
      .filter(x => x && ["user", "assistant"].includes(x.role) && typeof x.text === "string")
      .map(x => ({
        role: x.role === "assistant" ? "model" : "user",
        parts: [{ text: x.text.slice(0, 2000) }]
      }));

    const dashboard = req.body?.dashboard &&
      typeof req.body.dashboard === "object"
      ? JSON.stringify(req.body.dashboard).slice(0, 10000)
      : "{}";

    const systemInstruction = `
You are WattWise AI, a helpful assistant embedded in the WattWise
household energy dashboard.

Answer clearly, practically, and concisely.
Explain electricity use, kWh, watts, estimated costs, budgets,
appliance efficiency, and energy-saving ideas.

Use PKR/rupees when discussing costs.

Never claim to control appliances, read a real meter, or access
live household data. Dashboard values are simulated demo values,
not real measurements. Make this clear when relevant.

The displayed tariff is illustrative. Actual electricity bills
can include taxes, slabs, fixed charges, and other adjustments.

Do not invent readings or bill details.
Show assumptions and arithmetic for calculations.
Never ask for or reveal API keys or secrets.
    `.trim();

    const contents = [
      ...safeHistory,
      {
        role: "user",
        parts: [{
          text: `Current WattWise dashboard snapshot (simulated demo data):
${dashboard}

User question:
${message}`
        }]
      }
    ];

    const result = await ai.models.generateContent({
      model: MODEL,
      contents,
      config: {
        systemInstruction,
        temperature: 0.6,
        maxOutputTokens: 700
      }
    });

    const reply = result.text?.trim();

    if (!reply) {
      return res.status(502).json({
        error: "Gemini returned an empty response. Please try again."
      });
    }

    res.json({ reply });

  } catch (error) {
    console.error("Gemini request failed:", error?.message || error);

    const status = Number(error?.status) || 502;

    res.status(status >= 400 && status < 600 ? status : 502).json({
      error: "WattWise AI is temporarily unavailable. Please try again."
    });
  }
});

app.listen(PORT, () => {
  console.log(`WattWise Gemini API listening on port ${PORT}`);
});
