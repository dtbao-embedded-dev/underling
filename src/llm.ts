/**
 * Minimal client for an OpenAI-compatible /chat/completions endpoint, over
 * fetch. Retries transient failures; never echoes provider-specific fields
 * (such as reasoning text) back into the conversation.
 */
export type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type ChatMessage =
  | { role: "system" | "user"; content: string; tool_calls?: undefined; tool_call_id?: undefined }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[]; tool_call_id?: undefined }
  | { role: "tool"; content: string; tool_call_id: string; tool_calls?: undefined };

export type ToolSpec = {
  type: "function";
  function: { name: string; description: string; parameters: unknown };
};

export type Endpoint = {
  baseUrl: string;
  apiKey: string | undefined;
  requestTimeoutSec: number;
  retries: number;
  /** First retry delay; doubles each attempt. */
  backoffMs?: number;
};

export type ChatRequest = {
  model: string;
  messages: ChatMessage[];
  tools: ToolSpec[];
  temperature: number;
  maxTokens: number;
  extraBody: Record<string, unknown>;
};

export type ChatResult = {
  message: { role: "assistant"; content: string | null; tool_calls?: ToolCall[] };
  finishReason: string | undefined;
  usage: { prompt_tokens?: number; completion_tokens?: number } | undefined;
};

export class BackendError extends Error {
  override name = "BackendError";
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}

const url = (ep: Endpoint, path: string): string => ep.baseUrl.replace(/\/+$/, "") + path;

function headers(ep: Endpoint): Record<string, string> {
  const h: Record<string, string> = { "content-type": "application/json" };
  if (ep.apiKey) h.authorization = `Bearer ${ep.apiKey}`;
  return h;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); reject(signal.reason); }, { once: true });
  });
}

function errorText(body: string): string {
  try {
    const j = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
    const e = typeof j.error === "string" ? j.error : j.error?.message ?? j.message;
    if (e) return e;
  } catch {
    // not JSON
  }
  return body.slice(0, 300);
}

/** One HTTP attempt with its own timeout, linked to the caller's signal. */
async function attempt(ep: Endpoint, path: string, init: RequestInit, outer?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(ep.requestTimeoutSec * 1000);
  const signal = outer ? AbortSignal.any([outer, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetch(url(ep, path), { ...init, headers: headers(ep), signal });
  } catch (e) {
    if (outer?.aborted) throw outer.reason;
    if (timeout.aborted) {
      throw new BackendError(`request to ${ep.baseUrl} timed out after ${ep.requestTimeoutSec}s`, true);
    }
    const cause = (e as { cause?: { code?: string; message?: string } }).cause;
    throw new BackendError(`cannot reach ${ep.baseUrl}: ${cause?.code ?? cause?.message ?? (e as Error).message}`, true);
  }
  const text = await res.text();
  if (!res.ok) {
    const retryable = res.status === 429 || res.status >= 500;
    throw new BackendError(`HTTP ${res.status} from ${ep.baseUrl}: ${errorText(text)}`, retryable);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new BackendError(`invalid JSON from ${ep.baseUrl}: ${text.slice(0, 200)}`, false);
  }
}

async function withRetries<T>(ep: Endpoint, fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  let delay = ep.backoffMs ?? 1000;
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof BackendError) || !e.retryable || i >= ep.retries) throw e;
      await sleep(delay, signal);
      delay *= 2;
    }
  }
}

export async function chat(ep: Endpoint, req: ChatRequest, signal?: AbortSignal): Promise<ChatResult> {
  // Extra fields first: the protocol's own fields must not be overridden by accident.
  const body: Record<string, unknown> = {
    ...req.extraBody,
    model: req.model,
    messages: req.messages,
    temperature: req.temperature,
    max_tokens: req.maxTokens,
  };
  if (req.tools.length) {
    body.tools = req.tools;
    body.tool_choice = "auto";
  }
  const init: RequestInit = { method: "POST", body: JSON.stringify(body) };
  const json = await withRetries(ep, () => attempt(ep, "/chat/completions", init, signal), signal) as {
    choices?: Array<{ message?: { content?: string | null; tool_calls?: ToolCall[] }; finish_reason?: string }>;
    usage?: ChatResult["usage"];
  };
  const choice = json.choices?.[0];
  if (!choice?.message) throw new BackendError(`response from ${ep.baseUrl} has no choices`, false);
  const message: ChatResult["message"] = { role: "assistant", content: choice.message.content ?? null };
  if (choice.message.tool_calls?.length) message.tool_calls = choice.message.tool_calls;
  return { message, finishReason: choice.finish_reason, usage: json.usage };
}

export type ModelInfo = { id: string; contextLength: number | undefined };

/** GET /models. Some servers (vLLM) also report the context length. */
export async function listModels(ep: Endpoint, signal?: AbortSignal): Promise<ModelInfo[]> {
  const json = await attempt(ep, "/models", { method: "GET" }, signal) as {
    data?: Array<{ id: string; max_model_len?: number; context_length?: number }>;
  };
  return (json.data ?? []).map((m) => ({ id: m.id, contextLength: m.max_model_len ?? m.context_length }));
}
