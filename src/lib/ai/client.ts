import OpenAI from "openai";

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/";
const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const DEFAULT_LEGACY_BASE_URL = "https://api.xkiro.com/v1";
const DEFAULT_LEGACY_MODEL = "openai/gpt-5.3-codex-spark";

function getGeminiApiKey(): string | undefined {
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
