import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import type { Context } from "hono";

const app = new Hono();

// ── Rate limiting (in-memory, per IP + endpoint) ─────────────────────────
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX = 10; // 10 requests per minute per IP

type RateEntry = { count: number; resetAt: number };
const rateMap = new Map<string, RateEntry>();

function checkRateLimit(ip: string, endpoint: string): boolean {
  const key = `${ip}:${endpoint}`;
  const now = Date.now();
  const entry = rateMap.get(key);

  if (!entry || now > entry.resetAt) {
    rateMap.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW });
    return true;
  }

  if (entry.count >= RATE_LIMIT_MAX) {
    return false;
  }

  entry.count += 1;
  return true;
}

// ── Auth ─────────────────────────────────────────────────────────────────

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
const supabaseAdmin = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;

async function verifyAuth(c: Context): Promise<{ userId: string } | null> {
  const authHeader = c.req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice(7);
  if (!supabaseAdmin) {
    return null;
  }

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) {
    return null;
  }

  return { userId: data.user.id };
}

// ── Interfaces ───────────────────────────────────────────────────────────

interface GeminiResponse {
  transcript: string;
  resume: string;
  coverLetter: string;
  linkedinBio: string;
  strengths: string[];
  keywords: string[];
  name: string;
  role: string;
  resumeScore: {
    overall: number;
    clarity: number;
    atsKeywords: number;
    impact: number;
    completeness: number;
    notes: string[];
  };
  missingInfoPrompts: string[];
}

// ── Health check ─────────────────────────────────────────────────────────

app.get("/", (c) => c.json({ status: "ok", message: "VoiceCV API is running" }));

// ── Middleware: rate limit + auth ────────────────────────────────────────

app.use("/*", async (c, next) => {
  const ip = c.req.header("x-forwarded-for") || "unknown";
  const endpoint = c.req.path;

  if (!checkRateLimit(ip, endpoint)) {
    return c.json({ error: "Rate limit exceeded. Please try again later." }, 429);
  }

  await next();
});

// ── POST: Generate career documents from transcription ──────────────────

app.post("/generate", async (c: Context) => {
  const auth = await verifyAuth(c);
  if (!auth) {
    return c.json({ error: "Authentication required" }, 401);
  }

  try {
    const formData = await c.req.parseBody();
    const transcription = typeof formData.transcription === "string" ? formData.transcription : "";
    const audioBlob = formData.audioBlob as File | undefined;

    if (!transcription?.trim() && !audioBlob) {
      return c.json({ error: "transcription or audioBlob is required" }, 400);
    }

    // Validate audio size (max 5 MB)
    if (audioBlob && audioBlob.size > 5 * 1024 * 1024) {
      return c.json({ error: "audio file too large" }, 400);
    }

    // Validate audio type
    if (audioBlob && !["audio/webm", "audio/mp4", "audio/mpeg", "audio/wav", "audio/ogg", "audio/aac"].includes(audioBlob.type)) {
      return c.json({ error: "unsupported audio type" }, 400);
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return c.json({ error: "Server Gemini API key is missing" }, 500);
    }

    const ai = new GoogleGenAI({ apiKey });
    const MODEL_NAME = "gemini-3-flash-preview";

    // Build contents
    let contents: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
    if (audioBlob) {
      const arrayBuffer = await audioBlob.arrayBuffer();
      const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
      contents = [
        {
          text: `You are VoiceCV's transcription and career-document engine. Listen to the attached candidate audio, cleanly transcribe it, extract career facts, and generate ready-to-use job-search documents. Return ONLY valid JSON matching this structure: { "transcript": string, "resume": string, "coverLetter": string, "linkedinBio": string, "strengths": string[], "keywords": string[], "name": string, "role": string, "resumeScore": { overall: number, clarity: number, atsKeywords: number, impact: number, completeness: number, notes: string[] }, "missingInfoPrompts": string[] }`,
        },
        {
          inlineData: {
            mimeType: audioBlob.type,
            data: base64,
          },
        },
      ];
    } else {
      contents = [
        {
          text: `You are an expert career strategist. Process this transcription into career documents. Return ONLY valid JSON: { "transcript": string, "resume": string, "coverLetter": string, "linkedinBio": string, "strengths": string[], "keywords": string[], "name": string, "role": string, "resumeScore": { overall: number, clarity: number, atsKeywords: number, impact: number, completeness: number, notes: string[] }, "missingInfoPrompts": string[] }\n\nTranscription: ${transcription}`,
        },
      ];
    }

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents,
      config: {
        responseMimeType: "application/json",
      },
    });

    if (!response.text) {
      return c.json({ error: "AI returned no response" }, 500);
    }

    const parsed = JSON.parse(response.text) as GeminiResponse;

    return c.json({
      success: true,
      data: {
        transcript: parsed.transcript || "",
        resume: parsed.resume || "",
        coverLetter: parsed.coverLetter || "",
        linkedinBio: parsed.linkedinBio || "",
        strengths: parsed.strengths || [],
        keywords: parsed.keywords || [],
        name: parsed.name || "Candidate",
        role: parsed.role || "Professional Candidate",
        resumeScore: parsed.resumeScore || {
          overall: 72, clarity: 72, atsKeywords: 70, impact: 68, completeness: 66, notes: []
        },
        missingInfoPrompts: parsed.missingInfoPrompts || [],
      },
    });

  } catch (error: unknown) {
    console.error("Gemini generation error:", error);
    return c.json({ error: "Generation failed. Please try again." }, 500);
  }
});

// ── POST: Chat (for interview simulator) ────────────────────────────────

app.post("/chat", async (c: Context) => {
  const auth = await verifyAuth(c);
  if (!auth) {
    return c.json({ error: "Authentication required" }, 401);
  }

  try {
    const body = await c.req.json<{ messages: Array<{ role: string; content: string }>; systemInstruction?: string }>();

    if (!body.messages || !Array.isArray(body.messages) || body.messages.length === 0) {
      return c.json({ error: "messages is required" }, 400);
    }

    // Validate message content length
    const totalLength = body.messages.reduce((sum, m) => sum + m.content.length, 0);
    if (totalLength > 50000) {
      return c.json({ error: "Input too long" }, 400);
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return c.json({ error: "Server Gemini API key is missing" }, 500);
    }

    const ai = new GoogleGenAI({ apiKey });
    const MODEL_NAME = "gemini-3-flash-preview";

    const contents = body.messages.map((m) => ({
      role: m.role === 'ai' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents,
      config: {
        systemInstruction: body.systemInstruction,
        responseMimeType: "text/plain",
      },
    });

    if (!response.text) {
      return c.json({ error: "AI returned no response" }, 500);
    }

    return c.json({ text: response.text });

  } catch (error: unknown) {
    console.error("Chat error:", error);
    return c.json({ error: "AI could not respond. Please try again." }, 500);
  }
});

// ── POST: Refine a specific document ────────────────────────────────────

app.post("/refine", async (c: Context) => {
  const auth = await verifyAuth(c);
  if (!auth) {
    return c.json({ error: "Authentication required" }, 401);
  }

  try {
    const { documentType, content, action } = await c.req.json<{ documentType: string; content: string; action: string; tone?: string }>();

    if (!content?.trim()) {
      return c.json({ error: "content is required" }, 400);
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return c.json({ error: "Server Gemini API key is missing" }, 500);
    }

    const ai = new GoogleGenAI({ apiKey });

    const actionInstructions: Record<string, string> = {
      stronger: "Make the content more achievement-led, concrete, and persuasive. Add stronger verbs and clearer impact while staying truthful.",
      shorter: "Shorten the content while preserving the most important facts and keywords.",
      "more-human": "Make the content sound more natural, warm, and human without becoming casual.",
      "more-formal": "Make the content more formal, polished, and executive-ready.",
    };

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `
You are improving one VoiceCV document.

Document type: ${documentType}
Action: ${actionInstructions[action as keyof typeof actionInstructions] || actionInstructions.stronger}

Current content:
${content}

Return ONLY the revised markdown content. Do not wrap it in JSON or code fences.
`,
    });

    return c.json({
      success: true,
      revisedContent: response.text || content,
    });

  } catch (error: unknown) {
    console.error("Refine error:", error);
    return c.json({ error: "Refinement failed. Please try again." }, 500);
  }
});

serve(app);
