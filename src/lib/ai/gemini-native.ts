import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";

/**
 * Native Google Gemini REST transport (generateContent).
 *
 * The OpenAI-compatible endpoint
 * (generativelanguage.googleapis.com/v1beta/openai) returned HTTP 404 for
 * every model tried with the production key (2.5-flash, 2.0-flash,
 * 2.0-flash-lite, 1.5-flash — all 404 in ~80ms, live QA 16 Dec 2026), so
 * Gemini traffic now goes through the native API:
 *   POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent
 *   header: x-goog-api-key: <GEMINI_API_KEY>
 * The legacy (non-Gemini) provider keeps the OpenAI-compatible path.
 */

const GEMINI_NATIVE_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const REQUEST_TIMEOUT_MS = 60_000;

export interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: Record<string, any> };
  functionResponse?: { name: string; response: Record<string, any> };
  [key: string]: any;
}

export interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

export interface GeminiCallResult {
  /** Concatenated text parts (may be empty when only function calls). */
  text: string;
  functionCalls: Array<{ name: string; args: Record<string, any> }>;
  /** Raw model parts, echoed back into history verbatim (keeps thoughtSignature etc.). */
  modelParts: GeminiPart[];
}

export class GeminiApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "GeminiApiError";
    this.status = status;
  }
}

/** Safe key diagnostics — length + prefix shape only, NEVER the key value. */
export function describeApiKey(apiKey: string): string {
  return `len=${apiKey.length} startsWithAIza=${apiKey.startsWith("AIza")}`;
}

/**
 * Converts OpenAI-style chat messages to Gemini systemInstruction + contents.
 * - system messages merge into systemInstruction
 * - assistant tool_calls become model functionCall parts
 * - tool results become user functionResponse parts (name resolved from the
 *   matching assistant tool_call id; falls back to "tool")
 */
export function toGeminiContents(messages: ChatCompletionMessageParam[]): {
  systemInstruction?: { parts: Array<{ text: string }> };
  contents: GeminiContent[];
} {
  const systemTexts: string[] = [];
  const contents: GeminiContent[] = [];
  const toolNameById = new Map<string, string>();

  const pushContent = (role: "user" | "model", parts: GeminiPart[]) => {
    if (parts.length === 0) return;
    const last = contents[contents.length - 1];
    // Gemini requires alternating roles; merge consecutive same-role turns
    // (e.g. parallel tool results) into one content.
    if (last && last.role === role) {
      last.parts.push(...parts);
    } else {
      contents.push({ role, parts: [...parts] });
    }
  };

  for (const message of messages as any[]) {
    if (message.role === "system") {
      if (typeof message.content === "string" && message.content.trim()) {
        systemTexts.push(message.content);
      }
      continue;
    }

    if (message.role === "assistant") {
      const parts: GeminiPart[] = [];
      if (typeof message.content === "string" && message.content.trim()) {
        parts.push({ text: message.content });
      }
      for (const toolCall of message.tool_calls || []) {
        if (toolCall.type !== "function") continue;
        toolNameById.set(toolCall.id, toolCall.function.name);
        let args: Record<string, any> = {};
        try {
          args = JSON.parse(toolCall.function.arguments || "{}");
        } catch {
          args = {};
        }
        parts.push({ functionCall: { name: toolCall.function.name, args } });
      }
      pushContent("model", parts);
      continue;
    }

    if (message.role === "tool") {
      const name = toolNameById.get(message.tool_call_id) || "tool";
      let response: Record<string, any>;
      try {
        const parsed = JSON.parse(String(message.content || "{}"));
        response =
          parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? parsed
            : { result: parsed };
      } catch {
        response = { result: String(message.content || "") };
      }
      pushContent("user", [{ functionResponse: { name, response } }]);
      continue;
    }

    // user (and anything else) → user text
    const text =
      typeof message.content === "string"
        ? message.content
        : Array.isArray(message.content)
          ? message.content
              .map((part: any) => (part?.type === "text" ? part.text : ""))
              .filter(Boolean)
              .join("\n")
          : "";
    if (text.trim()) {
      pushContent("user", [{ text }]);
    }
  }

  return {
    systemInstruction: systemTexts.length
      ? { parts: [{ text: systemTexts.join("\n\n") }] }
      : undefined,
    contents,
  };
}

/**
 * Strips JSON-Schema keys the Gemini function-declaration subset rejects.
 * Our tool schemas are simple (type/properties/required/enum/description),
 * this is just belt-and-braces for future edits.
 */
function sanitizeSchema(schema: any): any {
  if (!schema || typeof schema !== "object") return schema;
  if (Array.isArray(schema)) return schema.map(sanitizeSchema);
  const blocked = new Set([
    "additionalProperties",
    "$schema",
    "$ref",
    "anyOf",
    "oneOf",
    "allOf",
    "not",
    "default",
    "examples",
  ]);
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (blocked.has(key)) continue;
    out[key] = sanitizeSchema(value);
  }
  return out;
}

/** OpenAI tool definitions → Gemini functionDeclarations. */
export function toGeminiTools(tools: ChatCompletionTool[] | undefined) {
  if (!tools || tools.length === 0) return undefined;
  const functionDeclarations = tools
    .filter((tool) => tool.type === "function")
    .map((tool: any) => ({
      name: tool.function.name,
      description: tool.function.description || "",
      parameters: sanitizeSchema(
        tool.function.parameters || { type: "object", properties: {} }
      ),
    }));
  return functionDeclarations.length ? [{ functionDeclarations }] : undefined;
}

export interface GeminiCallOptions {
  apiKey: string;
  model: string;
  systemInstruction?: { parts: Array<{ text: string }> };
  contents: GeminiContent[];
  tools?: ChatCompletionTool[];
  temperature?: number;
  /** Injectable for stub tests. */
  fetchImpl?: typeof fetch;
}

/**
 * One native generateContent call. Throws GeminiApiError with .status set
 * (404 → caller falls to next model; 429 → quota handling upstream).
 * Diagnostics log provider/model/key-shape/status + truncated Google error
 * body (safe: contains no key material).
 */
export async function callGeminiNative(options: GeminiCallOptions): Promise<GeminiCallResult> {
  const { apiKey, model, systemInstruction, contents, tools, temperature = 0.2 } = options;
  const fetchImpl = options.fetchImpl || fetch;
  const url = `${GEMINI_NATIVE_BASE_URL}/${encodeURIComponent(model)}:generateContent`;

  console.log(
    `[AI_CHAT] Calling AI provider (gemini-native, model=${model}, key ${describeApiKey(apiKey)})`
  );

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        ...(systemInstruction ? { systemInstruction } : {}),
        contents,
        ...(toGeminiTools(tools) ? { tools: toGeminiTools(tools) } : {}),
        generationConfig: { temperature },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (networkErr: any) {
    console.error(
      "[AI_CHAT_ERROR]",
      JSON.stringify({
        stage: "ai_provider",
        provider: "gemini-native",
        model,
        message: networkErr?.message || "Gemini request failed before response",
      })
    );
    throw networkErr;
  }

  const rawBody = await response.text().catch(() => "");

  if (!response.ok) {
    let googleMessage = "";
    try {
      googleMessage = JSON.parse(rawBody)?.error?.message || "";
    } catch {}
    console.error(
      "[AI_CHAT_ERROR]",
      JSON.stringify({
        stage: "ai_provider",
        provider: "gemini-native",
        model,
        key: describeApiKey(apiKey),
        status: response.status,
        googleError: (googleMessage || rawBody).slice(0, 500),
      })
    );
    throw new GeminiApiError(
      response.status,
      googleMessage ||
        `Gemini API request failed with status ${response.status}: ${rawBody.slice(0, 300)}`
    );
  }

  let data: any;
  try {
    data = JSON.parse(rawBody);
  } catch {
    throw new GeminiApiError(502, "Gemini API returned a non-JSON response.");
  }

  const candidate = data?.candidates?.[0];
  const parts: GeminiPart[] = candidate?.content?.parts || [];
  const text = parts
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("");
  const functionCalls = parts
    .filter((part) => part.functionCall?.name)
    .map((part) => ({
      name: part.functionCall!.name,
      args: (part.functionCall!.args || {}) as Record<string, any>,
    }));

  if (!candidate) {
    const blockReason = data?.promptFeedback?.blockReason;
    console.error(
      "[AI_CHAT_ERROR]",
      JSON.stringify({
        stage: "ai_provider",
        provider: "gemini-native",
        model,
        message: `Gemini returned no candidates${blockReason ? ` (blockReason=${blockReason})` : ""}`,
      })
    );
    throw new GeminiApiError(502, "No response returned from AI provider.");
  }

  console.log("[AI_CHAT] AI provider response received (gemini-native)");
  return { text, functionCalls, modelParts: parts };
}
