import { GoogleGenerativeAI } from "@google/generative-ai";

const MODEL_NAME = "gemini-2.5-flash"; // if this model name is rejected by the API/SDK, fall back to "gemini-2.0-flash"

let client: GoogleGenerativeAI | null = null;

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
  if (!client) client = new GoogleGenerativeAI(apiKey);
  return client;
}

export async function generateJson<T>(opts: {
  prompt: string;
  responseSchema: object;
  imageInline?: { mimeType: string; data: string };
  systemInstruction?: string;
}): Promise<T> {
  const genAI = getClient();
  const model = genAI.getGenerativeModel({
    model: MODEL_NAME,
    systemInstruction: opts.systemInstruction,
    generationConfig: {
      responseMimeType: "application/json",
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      responseSchema: opts.responseSchema as any,
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const parts: any[] = [{ text: opts.prompt }];
  if (opts.imageInline) {
    parts.unshift({ inlineData: opts.imageInline });
  }

  try {
    const result = await model.generateContent(parts);
    const text = result.response.text();
    return JSON.parse(text) as T;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (err: any) {
    if (err instanceof GeminiConfigError) throw err;
    const message = err?.message || "Gemini request failed";
    if (message.includes("429") || message.toLowerCase().includes("quota")) {
      throw new GeminiRequestError(
        "The demo is getting a lot of traffic right now (free-tier rate limit hit). Please try again in a minute.",
        429
      );
    }
    throw new GeminiRequestError("The AI model failed to process this request. Please try again.", 500);
  }
}
