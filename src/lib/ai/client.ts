import OpenAI from "openai";

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/";
// Lite first: gemini-3.8-flash was accepted live but too slow (Vercel 60s
// timeout, 16 Dec 2026); flash-lite answers much faster for Copilot.
const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_LEGACY_BASE_URL = "https://api.xkiro.com/v1";
const DEFAULT_LEGACY_MODEL = "openai/gpt-5.3-codex-spark";

export function getGeminiApiKey(): string | undefined {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return apiKey || undefined;
}

/**
 * Returns the server-configured AI API key.
 *
 * Google Gemini is the primary provider when GEMINI_API_KEY is configured.
 * Until then, the previous AI_API_KEY/XKIRO_API_KEY configuration remains as
 * a fallback so existing deployments keep working unchanged.
 */
export function getAiApiKey(): string | undefined {
  return getGeminiApiKey() || process.env.AI_API_KEY || process.env.XKIRO_API_KEY;
}

/**
 * Returns the active provider's OpenAI-compatible base URL.
 */
export function getAiBaseUrl(): string {
  if (getGeminiApiKey()) {
    return GEMINI_BASE_URL;
  }

  return process.env.AI_BASE_URL || process.env.XKIRO_BASE_URL || DEFAULT_LEGACY_BASE_URL;
}

/**
 * Returns the active provider's model name.
 */
export function getAiModel(): string {
  if (getGeminiApiKey()) {
    return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  }

  return process.env.AI_MODEL || process.env.XKIRO_MODEL || DEFAULT_LEGACY_MODEL;
}

/**
 * Gemini models tried, in order, when the configured model 404s
 * (model not found / not available for this API key). The configured
 * model — GEMINI_MODEL env override or the default — is always first.
 */
export const GEMINI_MODEL_FALLBACKS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
] as const;

/**
 * Ordered model candidates for one request: the configured model first,
 * then the Gemini fallback chain (Gemini provider only — the legacy
 * provider keeps its existing single-model behaviour). Duplicates removed,
 * so an env override equal to a fallback model is only tried once.
 */
export function getAiModelCandidates(primaryModel: string = getAiModel()): string[] {
  const isGemini = Boolean(getGeminiApiKey()) || primaryModel.startsWith("gemini");
  if (!isGemini) {
    return [primaryModel];
  }
  return Array.from(new Set([primaryModel, ...GEMINI_MODEL_FALLBACKS]));
}

/**
 * True only for "model not found" style provider errors (HTTP 404 or an
 * explicit model-not-found code/message). Quota/rate-limit (429) and all
 * other errors return false so they propagate unchanged — no fallback
 * loop on 429.
 */
export function isModelNotFoundError(error: any): boolean {
  const status = error?.status ?? error?.response?.status;
  if (status === 429) {
    return false;
  }
  if (status === 404) {
    return true;
  }
  const code = String(error?.code || error?.error?.code || "");
  if (/model_not_found|NOT_FOUND/i.test(code)) {
    return true;
  }
  const message = String(error?.message || "");
  return /model[^.]*not found|not found[^.]*model/i.test(message);
}

/**
 * Returns the active AI provider name.
 */
export function getAiProvider(): string {
  if (getGeminiApiKey()) {
    return "gemini";
  }

  return process.env.AI_PROVIDER || "xkiro";
}

/**
 * Initializes and returns the OpenAI-compatible AI client for Rehanza AI.
 * Uses server-side credentials strictly - no keys exposed to the client.
 */
export function getAiClient(): OpenAI {
  const apiKey = getAiApiKey();
  if (!apiKey) {
    throw new Error(
      "AI API key is not configured in server environment. Set GEMINI_API_KEY (preferred) or AI_API_KEY.",
    );
  }

  return new OpenAI({
    apiKey,
    baseURL: getAiBaseUrl(),
    maxRetries: 2,
    timeout: 60_000,
  });
}

export const AI_MODEL = getAiModel();
