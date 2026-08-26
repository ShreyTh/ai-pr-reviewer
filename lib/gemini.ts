import { GoogleGenAI } from "@google/genai";

// "gemini-flash-latest" is an alias Google hot-swaps to the current
// recommended Flash model, so this doesn't need to be re-pinned by hand
// every time a specific dated model version gets deprecated/sunset.
const MODEL_NAME = "gemini-flash-latest";

let client: GoogleGenAI | null = null;

export class GeminiConfigError extends Error {}
export class GeminiRequestError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new GeminiConfigError("GEMINI_API_KEY is not set");
  }
  if (!client) client = new GoogleGenAI({ apiKey });
  return client;
}

export async function generateJson<T>(opts: {
  prompt: string;
  responseSchema: object;
  imageInline?: { mimeType: string; data: string };
  systemInstruction?: string;
}): Promise<T> {
  const ai = getClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const contents: any[] = [{ text: opts.prompt }];
  if (opts.imageInline) {
    contents.unshift({ inlineData: opts.imageInline });
  }

  try {
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents,
      config: {
        responseMimeType: "application/json",
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        responseSchema: opts.responseSchema as any,
        systemInstruction: opts.systemInstruction,
      },
    });

    const text = response.text;
    if (!text) {
      throw new GeminiRequestError("The AI model returned an empty response. Please try again.", 502);
    }
    return JSON.parse(text) as T;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (err: any) {
    if (err instanceof GeminiConfigError || err instanceof GeminiRequestError) throw err;
    // Logged server-side only (Vercel function logs) - never exposed to the client.
    console.error("Gemini request failed:", err);
    const message = err?.message || "Gemini request failed";
    if (
      message.includes("429") ||
      message.toLowerCase().includes("quota") ||
      message.toLowerCase().includes("resource_exhausted")
    ) {
      throw new GeminiRequestError(
        "The demo is getting a lot of traffic right now (free-tier rate limit hit). Please try again in a minute.",
        429
      );
    }
    throw new GeminiRequestError("The AI model failed to process this request. Please try again.", 500);
  }
}
