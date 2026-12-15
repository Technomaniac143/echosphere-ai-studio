import type { z } from "zod";

/**
 * Minimal server-only Gemini client.
 * Asks for JSON, validates it against a zod schema, and falls back across
 * model ids so a retired model does not take the product down.
 */
const DEFAULT_MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-flash-latest"];
const REQUEST_TIMEOUT_MS = 60_000;

export type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } };

export class AiError extends Error {}

function models(): string[] {
  const configured = process.env["GEMINI_MODEL"]?.trim();
  return [...new Set([configured, ...DEFAULT_MODELS].filter(Boolean) as string[])];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Calls a model, retrying once when Google reports it as temporarily overloaded. */
async function callWithRetry(model: string, parts: GeminiPart[], temperature: number) {
  const res = await callModel(model, parts, temperature);
  if (res.status !== 500 && res.status !== 503) return res;
  console.warn(`[gemini] ${model}: ${res.status}, retrying once`);
  await sleep(1500);
  return callModel(model, parts, temperature);
}

async function callModel(model: string, parts: GeminiPart[], temperature: number) {
  const key = process.env["GEMINI_API_KEY"];
  if (!key) throw new AiError("The AI service is not configured (GEMINI_API_KEY is missing).");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: { responseMimeType: "application/json", temperature },
        }),
      },
    );
  } finally {
    clearTimeout(timer);
  }
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    const match = raw.match(/[[{][\s\S]*[\]}]/);
    if (match) return JSON.parse(match[0]);
    throw new AiError("The AI returned a response that could not be read.");
  }
}

export async function generateJson<T extends z.ZodTypeAny>(
  schema: T,
  parts: GeminiPart[] | string,
  { temperature = 0.6 }: { temperature?: number } = {},
): Promise<z.infer<T>> {
  const content = typeof parts === "string" ? [{ text: parts }] : parts;
  let lastError = "no model was tried";

  for (const model of models()) {
    let res: Response;
    try {
      res = await callWithRetry(model, content, temperature);
    } catch (e) {
      lastError = `${model}: ${e instanceof Error && e.name === "AbortError" ? "timed out" : String(e)}`;
      console.warn(`[gemini] ${lastError}`);
      continue;
    }

    if (res.status === 401 || res.status === 403) {
      throw new AiError("The AI service rejected the configured API key.");
    }
    if (res.status === 429) {
      throw new AiError("The AI service is busy right now. Please try again in a moment.");
    }
    if (!res.ok) {
      // 404 / 400: retired model id; 5xx: still overloaded. Try the next model.
      lastError = `${model}: ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`;
      console.warn(`[gemini] ${lastError}`);
      continue;
    }

    const json = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const raw = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!raw.trim()) {
      lastError = `${model}: empty response`;
      console.warn(`[gemini] ${lastError}`);
      continue;
    }

    const parsed = schema.safeParse(parseJson(raw));
    if (parsed.success) return parsed.data;
    lastError = `${model}: response did not match the expected shape (${parsed.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ")})`;
    console.warn(`[gemini] ${lastError}`);
  }

  console.error(`[gemini] all models failed: ${lastError}`);
  throw new AiError("The AI service could not complete this request. Please try again.");
}
