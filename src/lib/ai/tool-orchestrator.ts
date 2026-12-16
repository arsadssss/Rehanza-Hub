import type {
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";
import OpenAI from "openai";
import { executeCrmTool } from "./tool-executor";
import { getAiModelCandidates, getGeminiApiKey, isModelNotFoundError } from "./client";
import {
  callGeminiNative,
  toGeminiContents,
  type GeminiContent,
} from "./gemini-native";

/**
 * Strict allowlist of permitted tools.
 * Arbitrary tool names supplied by the model will be safely rejected.
 */
export const ALLOWED_CRM_TOOLS = new Set([
  "get_dashboard_summary",
  "get_business_kpis",
  "get_financial_summary",
  "get_reconciliation_financials",
  "get_order_analytics",
  "get_payment_summary",
  "get_reconciliation_summary",
  "get_sku_analytics",
  "get_sku_profitability_and_rankings",
  "get_business_intelligence",
  "get_decision_engine_recommendations",
  "get_inventory_status",
  "get_inventory_and_stock_risks",
  "get_low_stock_products",
  "get_product_performance",
  "get_expense_summary",
  "get_vendor_summary",
  "get_task_summary",
  "get_tasks_and_operations",
  "get_inventory_forecast",
  "get_inventory_forecast_and_demand",
  "get_upcoming_stock_warnings",
  "get_daily_financial_trends",
]);

/**
 * Human-readable names for sources presented to the user.
 */
export const TOOL_HUMAN_SOURCES: Record<string, string> = {
  get_dashboard_summary: "Dashboard KPIs",
  get_business_kpis: "Dashboard KPIs",
  get_financial_summary: "Reconciliation Financials",
  get_reconciliation_financials: "Reconciliation Financials",
  get_order_analytics: "Order Analytics",
  get_payment_summary: "Payment & Settlement Records",
  get_reconciliation_summary: "Reconciliation Summary",
  get_sku_analytics: "SKU Unit Economics",
  get_sku_profitability_and_rankings: "SKU Unit Economics",
  get_business_intelligence: "Decision Engine",
  get_decision_engine_recommendations: "Decision Engine",
  get_inventory_status: "Inventory Status",
  get_inventory_and_stock_risks: "Inventory Status",
  get_low_stock_products: "Low Stock Inventory",
  get_product_performance: "Product Performance",
  get_expense_summary: "Operating Expenses",
  get_vendor_summary: "Vendor Ledgers",
  get_task_summary: "Operational Tasks",
  get_tasks_and_operations: "Operational Tasks",
  get_inventory_forecast: "Demand Forecast",
  get_inventory_forecast_and_demand: "Demand Forecast",
  get_upcoming_stock_warnings: "Stock Runout Warnings",
  get_daily_financial_trends: "Daily Trends",
};

export interface NormalizedToolCall {
  id: string;
  name: string;
  args: Record<string, any>;
  isTextual: boolean;
}

/**
 * Parses tool calls from raw assistant text content.
 * Supports:
 * 1. DSML syntax: <| | DSML | | calls><| | DSML | | invoke name="...">...</invoke>
 * 2. XML syntax: <invoke name="...">...</invoke> or <invoke name="..." />
 * 3. DeepSeek Unicode: <｜tool calls｜><｜tool call:begin｜>function<｜tool sep｜>name...
 * 4. JSON blocks: <tool_call>{"name": "...", "arguments": {...}}</tool_call>
 */
export function parseToolCallsFromContent(content: string): Array<{ name: string; args: Record<string, any> }> {
  if (!content || typeof content !== "string") return [];
  const results: Array<{ name: string; args: Record<string, any> }> = [];

  // 1. DSML & Standard XML Invoke blocks: <invoke name="..."> or <| | DSML | | invoke name="...">
  const invokeRegex = /<(?:[|｜]\s*[|｜]\s*DSML\s*[|｜]\s*[|｜]\s*)?invoke\s+name=["'']([^"'']+)["''](?:\s*\/>|>([\s\S]*?)<\/(?:[|｜]\s*[|｜]\s*DSML\s*[|｜]\s*[|｜]\s*)?invoke>)/gi;
  let match: RegExpExecArray | null;

  while ((match = invokeRegex.exec(content)) !== null) {
    const rawName = match[1]?.trim();
    const body = match[2]?.trim() || "";
    const args: Record<string, any> = {};

    if (body) {
      // Parse <parameter name="...">value</parameter>
      const paramRegex = /<parameter\s+name=["'']([^"'']+)["'']>([\s\S]*?)<\/parameter>/gi;
      let pMatch: RegExpExecArray | null;
      let foundParam = false;
      while ((pMatch = paramRegex.exec(body)) !== null) {
        foundParam = true;
        const pName = pMatch[1]?.trim();
        const pVal = pMatch[2]?.trim();
        try {
          args[pName] = JSON.parse(pVal);
        } catch {
          args[pName] = pVal;
        }
      }

      // If no <parameter> tags, test for raw JSON in the invoke body
      if (!foundParam) {
        try {
          const jsonParsed = JSON.parse(body);
          if (typeof jsonParsed === "object" && jsonParsed !== null) {
            Object.assign(args, jsonParsed);
          }
        } catch {}
      }
    }

    if (rawName) {
      results.push({ name: rawName, args });
    }
  }

  // 2. <tool_call> ... </tool_call> blocks
  const toolCallTagRegex = /<tool_call>([\s\S]*?)<\/tool_call>/gi;
  let tcMatch: RegExpExecArray | null;
  while ((tcMatch = toolCallTagRegex.exec(content)) !== null) {
    try {
      const parsed = JSON.parse(tcMatch[1].trim());
      if (parsed.name) {
        results.push({
          name: parsed.name,
          args: typeof parsed.arguments === "object" ? parsed.arguments : (JSON.parse(parsed.arguments || "{}")),
        });
      }
    } catch {}
  }

  // 3. DeepSeek Unicode special tokens: <｜tool call:begin｜>function<｜tool sep｜>name
  const deepSeekSpecialRegex = /<[|｜]tool call:begin[|｜]>(?:function<[|｜]tool sep[|｜]>)?([a-zA-Z0-9_-]+)(?:[\r\n\s]*```(?:json)?\s*([\s\S]*?)\s*```)?[\s\S]*?(?:<[|｜]tool call:end[|｜]>|$)/gi;
  let dsMatch: RegExpExecArray | null;
  while ((dsMatch = deepSeekSpecialRegex.exec(content)) !== null) {
    const rawName = dsMatch[1]?.trim();
    let args: Record<string, any> = {};
    if (dsMatch[2]) {
      try {
        args = JSON.parse(dsMatch[2].trim());
      } catch {}
    }
    if (rawName) {
      results.push({ name: rawName, args });
    }
  }

  return results;
}

/**
 * Sanitizes assistant responses to ensure NO internal tool calls, XML, DSML,
 * thinking tags (<think>, <thought>), or DSL tokens ever reach the user.
 */
export function sanitizeAssistantResponse(text: string): string {
  if (!text || typeof text !== "string") return "";

  let cleaned = text;

  // 1. Remove reasoning / thought blocks
  cleaned = cleaned.replace(/<(?:think|thought)>[\s\S]*?<\/(?:think|thought)>/gi, "");

  // 2. Remove invoke blocks (with or without DSML prefix)
  cleaned = cleaned.replace(/<(?:[|｜]\s*[|｜]\s*DSML\s*[|｜]\s*[|｜]\s*)?invoke[\s\S]*?<\/(?:[|｜]\s*[|｜]\s*DSML\s*[|｜]\s*[|｜]\s*)?invoke>/gi, "");
  cleaned = cleaned.replace(/<(?:[|｜]\s*[|｜]\s*DSML\s*[|｜]\s*[|｜]\s*)?invoke[^>]*\/>/gi, "");

  // 3. Remove parameter tags
  cleaned = cleaned.replace(/<parameter[\s\S]*?<\/parameter>/gi, "");

  // 4. Remove opening/closing call wrappers (e.g. <| | DSML | | calls>)
  cleaned = cleaned.replace(/<\/?(?:[|｜]\s*[|｜]\s*DSML\s*[|｜]\s*[|｜]\s*)?calls?>/gi, "");

  // 5. Remove DeepSeek unicode tool markers
  cleaned = cleaned.replace(/<[|｜]tool calls[|｜]>/gi, "");
  cleaned = cleaned.replace(/<[|｜]tool call:[^>]+>/gi, "");
  cleaned = cleaned.replace(/<[|｜]tool sep[|｜]>/gi, "");
  cleaned = cleaned.replace(/<[|｜]tool call:end[|｜]>/gi, "");

  // 6. Remove <tool_call>...</tool_call>
  cleaned = cleaned.replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "");

  return cleaned.trim();
}

export interface OrchestratorResult {
  answer: string;
  sources: string[];
  toolsUsed: Array<{ name: string; args: any }>;
}

/**
 * Executes an autonomous, multi-turn AI tool-calling loop.
 * Detects both native OpenAI tool_calls and textual DSML/XML tool invocations.
 * Guarantees zero leakage of internal tool markup to the user.
 */

/**
 * Gemini native-REST variant of the tool loop (generateContent).
 * Same allowlist / sources / sanitize guarantees as the OpenAI-compat loop;
 * only the transport and message format differ. Model fallback on 404:
 * configured model (flash-lite default) → gemini-3.8-flash. 429 quota
 * errors propagate unchanged for the route's Hindi quota message.
 */
async function runGeminiNativeOrchestrator(
  apiKey: string,
  model: string,
  messages: ChatCompletionMessageParam[],
  tools: ChatCompletionTool[],
  accountId: string,
  maxTurns: number
): Promise<OrchestratorResult> {
  const { systemInstruction, contents } = toGeminiContents(messages);
  const modelCandidates = getAiModelCandidates(model);
  const failedModels = new Set<string>();
  let activeModel = modelCandidates[0];
  const toolsExecuted: Array<{ name: string; args: any }> = [];
  const sourcesSet = new Set<string>();
  let finalAnswer = "";
  let turn = 0;

  // Overall budget inside the route's 60s maxDuration: each attempt gets
  // at most 25s, and never more than the time left, so a slow model can
  // still fall back instead of eating the whole function timeout.
  const deadline = Date.now() + 55_000;
  const callWithFallback = async (withTools: boolean) => {
    for (;;) {
      const remainingMs = deadline - Date.now();
      if (remainingMs < 3_000) {
        throw new Error("AI response timed out. Please try again.");
      }
      try {
        return await callGeminiNative({
          apiKey,
          model: activeModel,
          systemInstruction,
          contents,
          tools: withTools ? tools : undefined,
          temperature: 0.2,
          timeoutMs: Math.min(25_000, remainingMs),
        });
      } catch (apiErr: any) {
        failedModels.add(activeModel);
        const isTimeout =
          apiErr?.name === "TimeoutError" || apiErr?.name === "AbortError";
        const nextModel =
          isModelNotFoundError(apiErr) || isTimeout
            ? modelCandidates.find((candidate) => !failedModels.has(candidate))
            : undefined;
        if (!nextModel) {
          throw apiErr;
        }
        console.warn(
          `[AI_CHAT] Model "${activeModel}" failed with status ${apiErr?.status} (${apiErr?.message}). Falling back to "${nextModel}"...`
        );
        activeModel = nextModel;
      }
    }
  };

  while (turn < maxTurns) {
    turn++;
    const result = await callWithFallback(true);

    const detectedCalls: NormalizedToolCall[] = result.functionCalls.map(
      (call, index) => ({
        id: `call_gemini_${turn}_${index}`,
        name: call.name,
        args: call.args || {},
        isTextual: false,
      })
    );
    // Textual tool-call fallback, same as the OpenAI-compat loop.
    for (const call of parseToolCallsFromContent(result.text || "")) {
      detectedCalls.push({
        id: `call_textual_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        name: call.name,
        args: call.args,
        isTextual: true,
      });
    }

    if (detectedCalls.length === 0) {
      finalAnswer = sanitizeAssistantResponse(result.text || "");
      break;
    }

    console.log("[AI_CHAT] Tool execution started");
    // Echo the model's own parts back (preserves functionCall parts and any
    // thoughtSignature), then append functionResponse parts as a user turn.
    contents.push({ role: "model", parts: result.modelParts });

    const responseParts = await Promise.all(
      detectedCalls.map(async (call) => {
        toolsExecuted.push({ name: call.name, args: call.args });

        if (!ALLOWED_CRM_TOOLS.has(call.name)) {
          console.warn(`[AI Security] Rejected disallowed tool: ${call.name}`);
          return {
            functionResponse: {
              name: call.name,
              response: { error: `Tool "${call.name}" is not permitted or unknown.` },
            },
          };
        }

        sourcesSet.add(TOOL_HUMAN_SOURCES[call.name] || "CRM Live Data");

        try {
          const toolResult = await executeCrmTool(call.name, call.args, accountId);
          const response =
            toolResult && typeof toolResult === "object" && !Array.isArray(toolResult)
              ? toolResult
              : { result: toolResult };
          return { functionResponse: { name: call.name, response } };
        } catch (toolErr: any) {
          console.error(
            "[AI_CHAT_ERROR]",
            JSON.stringify({
              stage: "tool",
              message: `Failed executing ${call.name}: ${toolErr?.message || "unknown error"}`,
            })
          );
          return {
            functionResponse: {
              name: call.name,
              response: {
                error: `Failed to retrieve data for ${call.name}. Please proceed with available context.`,
              },
            },
          };
        }
      })
    );
    contents.push({ role: "user", parts: responseParts } as GeminiContent);
  }

  if (!finalAnswer && turn >= maxTurns) {
    console.log("[AI_CHAT] Final synthesis after max tool turns");
    const finalResult = await callWithFallback(false);
    finalAnswer = sanitizeAssistantResponse(finalResult.text || "");
  }

  if (!finalAnswer) {
    finalAnswer = "I analyzed your business data, but could not format the final summary. Please try asking again.";
  }

  return {
    answer: finalAnswer,
    sources: Array.from(sourcesSet),
    toolsUsed: toolsExecuted,
  };
}

export async function runToolOrchestrator(
  client: OpenAI,
  model: string,
  messages: ChatCompletionMessageParam[],
  tools: ChatCompletionTool[],
  accountId: string,
  maxTurns: number = 4
): Promise<OrchestratorResult> {
  // Gemini keys go through the native REST transport — the
  // OpenAI-compatible endpoint 404s for every model with the production
  // key. Legacy provider config keeps the OpenAI-compat loop below.
  const geminiApiKey = getGeminiApiKey();
  if (geminiApiKey) {
    return runGeminiNativeOrchestrator(
      geminiApiKey,
      model,
      messages,
      tools,
      accountId,
      maxTurns
    );
  }

  let turn = 0;
  let finalAnswer = "";
  // Configured model first (GEMINI_MODEL override or default), then the
  // Gemini fallback chain. `activeModel` is remembered for the whole
  // request, so once a fallback model works, later tool-loop turns and
  // the final synthesis keep using it instead of re-404ing.
  const modelCandidates = getAiModelCandidates(model);
  const failedModels = new Set<string>();
  let activeModel = modelCandidates[0];
  const toolsExecuted: Array<{ name: string; args: any }> = [];
  const sourcesSet = new Set<string>();

  /**
   * One provider call with model fallback. Only 404 / model-not-found
   * errors advance to the next candidate; every other error (incl. 429
   * quota) is rethrown unchanged so the route's quota handling applies.
   * Legacy (non-Gemini) provider keeps its existing Mistral fallback on
   * 404/403 — that model does not exist on the Gemini endpoint.
   */
  const createCompletion = async (
    params: Omit<ChatCompletionCreateParamsNonStreaming, "model">
  ): Promise<any> => {
    for (;;) {
      console.log(`[AI_CHAT] Calling AI provider (${activeModel})`);
      try {
        const completion = await client.chat.completions.create({
          ...params,
          model: activeModel,
        });
        console.log("[AI_CHAT] AI provider response received");
        return completion;
      } catch (apiErr: any) {
        failedModels.add(activeModel);

        let nextModel: string | undefined;
        if (isModelNotFoundError(apiErr)) {
          nextModel = modelCandidates.find((candidate) => !failedModels.has(candidate));
          // Legacy provider has no candidate chain; keep its Mistral fallback.
          if (!nextModel && modelCandidates.length === 1 && activeModel !== "mistralai/mistral-large-2512") {
            nextModel = "mistralai/mistral-large-2512";
          }
        } else if (
          apiErr?.status === 403 &&
          modelCandidates.length === 1 &&
          activeModel !== "mistralai/mistral-large-2512"
        ) {
          nextModel = "mistralai/mistral-large-2512";
        }

        if (!nextModel) {
          console.error(
            "[AI_CHAT_ERROR]",
            JSON.stringify({
              stage: "ai_provider",
              message: apiErr?.message || "AI provider request failed",
            })
          );
          throw apiErr;
        }

        console.warn(
          `[AI_CHAT] Model "${activeModel}" failed with status ${apiErr?.status} (${apiErr?.message}). Falling back to "${nextModel}"...`
        );
        activeModel = nextModel;
      }
    }
  };

  while (turn < maxTurns) {
    turn++;

    const completion: any = await createCompletion({
      messages,
      tools,
      tool_choice: "auto",
      temperature: 0.2,
    });

    const assistantMessage = completion.choices[0]?.message;
    if (!assistantMessage) {
      throw new Error("No response returned from AI provider.");
    }

    // Collect all tool calls (native and textual)
    const detectedCalls: NormalizedToolCall[] = [];

    // Check native tool calls
    if (assistantMessage.tool_calls && assistantMessage.tool_calls.length > 0) {
      for (const tc of assistantMessage.tool_calls) {
        if (tc.type === "function") {
          let args = {};
          try {
            args = JSON.parse(tc.function.arguments || "{}");
          } catch {
            args = {};
          }
          detectedCalls.push({
            id: tc.id,
            name: tc.function.name,
            args,
            isTextual: false,
          });
        }
      }
    }

    // Check textual tool calls in content
    const textualCalls = parseToolCallsFromContent(assistantMessage.content || "");
    for (const tc of textualCalls) {
      detectedCalls.push({
        id: `call_textual_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        name: tc.name,
        args: tc.args,
        isTextual: true,
      });
    }

    // If tool calls were detected, execute them server-side
    if (detectedCalls.length > 0) {
      console.log("[AI_CHAT] Tool execution started");

      // Append formatted assistant message with tool_calls for API schema compliance
      messages.push({
        role: "assistant",
        content: null,
        tool_calls: detectedCalls.map((c) => ({
          id: c.id,
          type: "function" as const,
          function: {
            name: c.name,
            arguments: JSON.stringify(c.args),
          },
        })),
      });

      const toolPromises = detectedCalls.map(async (call) => {
        toolsExecuted.push({ name: call.name, args: call.args });

        // Security check: validate against allowlist
        if (!ALLOWED_CRM_TOOLS.has(call.name)) {
          console.warn(`[AI Security] Rejected disallowed tool: ${call.name}`);
          return {
            role: "tool" as const,
            tool_call_id: call.id,
            content: JSON.stringify({
              error: `Tool "${call.name}" is not permitted or unknown.`,
            }),
          };
        }

        const sourceLabel = TOOL_HUMAN_SOURCES[call.name] || "CRM Live Data";
        sourcesSet.add(sourceLabel);

        try {
          const result = await executeCrmTool(call.name, call.args, accountId);
          return {
            role: "tool" as const,
            tool_call_id: call.id,
            content: JSON.stringify(result),
          };
        } catch (toolErr: any) {
          console.error(
            "[AI_CHAT_ERROR]",
            JSON.stringify({
              stage: "tool",
              message: `Failed executing ${call.name}: ${toolErr?.message || "unknown error"}`,
            })
          );
          return {
            role: "tool" as const,
            tool_call_id: call.id,
            content: JSON.stringify({
              error: `Failed to retrieve data for ${call.name}. Please proceed with available context.`,
            }),
          };
        }
      });

      const toolResults = await Promise.all(toolPromises);
      messages.push(...toolResults);
    } else {
      // No tool calls requested: assistant has provided the natural language response
      finalAnswer = sanitizeAssistantResponse(assistantMessage.content || "");
      break;
    }
  }

  // Fallback: If loop reached max turns without a final textual answer, force synthesis
  if (!finalAnswer && turn >= maxTurns) {
    console.log("[AI_CHAT] Final synthesis after max tool turns");
    // Same fallback-aware call: uses the remembered working model, and
    // still falls forward if this call is the one that 404s.
    const finalCompletion = await createCompletion({
      messages,
      temperature: 0.2,
    });
    finalAnswer = sanitizeAssistantResponse(finalCompletion.choices[0]?.message?.content || "");
  }

  // If answer is still empty or failed to sanitize, provide a safe fallback
  if (!finalAnswer) {
    finalAnswer = "I analyzed your business data, but could not format the final summary. Please try asking again.";
  }

  return {
    answer: finalAnswer,
    sources: Array.from(sourcesSet),
    toolsUsed: toolsExecuted,
  };
}

