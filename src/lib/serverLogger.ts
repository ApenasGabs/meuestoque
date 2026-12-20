export type ServerLogLevel = "info" | "warn" | "error" | "fatal";

export interface ExtractedErrorDetails {
  name?: string;
  code?: string;
  message: string;
  details?: string;
  hint?: string;
  stack?: string;
}

export interface ServerLogEntry {
  timestamp: string;
  level: ServerLogLevel;
  service: "meuestoque";
  context: string;
  message: string;
  errorCode?: string;
  fingerprint: string;
  error?: ExtractedErrorDetails;
  metadata?: Record<string, unknown>;
}

export type ServerLogSink = (entry: ServerLogEntry) => void;

const SERVICE_NAME = "meuestoque" as const;
const MAX_MESSAGE_LENGTH = 500;
const MAX_STACK_LENGTH = 1500;
const REDACTED_VALUE = "[REDACTED]";
const SENSITIVE_KEY_PATTERN = /(authorization|token|password|passwd|secret|api[_-]?key|cookie|credential)/i;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;

let activeLogSink: ServerLogSink | null = null;

const redactString = (value: string): string => {
  return value
    .replace(BEARER_PATTERN, `Bearer ${REDACTED_VALUE}`)
    .replace(JWT_PATTERN, REDACTED_VALUE);
};

const truncateText = (value: string, maxLength: number): string => {
  const sanitized = redactString(value);
  if (sanitized.length <= maxLength) {
    return sanitized;
  }
  return `${sanitized.slice(0, maxLength)}...`;
};

const sanitizeValue = (value: unknown, seen: WeakSet<object>, depth: number): unknown => {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === "string") {
    return redactString(value);
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (typeof value !== "object") {
    return value;
  }
  if (depth > 6) {
    return "[MaxDepth]";
  }
  if (seen.has(value)) {
    return "[Circular]";
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, seen, depth + 1));
  }

  const output: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      output[key] = REDACTED_VALUE;
    } else {
      output[key] = sanitizeValue(val, seen, depth + 1);
    }
  }
  return output;
};

/**
 * Safely serializes arbitrary values to JSON without throwing on circular references
 * or BigInt values, while redacting sensitive keys and tokens.
 *
 * @param value - Value to serialize.
 * @returns Valid JSON string.
 */
export const safeJsonStringify = (value: unknown): string => {
  try {
    const sanitized = sanitizeValue(value, new WeakSet<object>(), 0);
    return JSON.stringify(sanitized);
  } catch {
    return JSON.stringify({
      service: SERVICE_NAME,
      level: "error",
      message: "Failed to serialize log payload",
    });
  }
};

const normalizeCodeSegment = (value: string): string => {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._:-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
};

const normalizeFingerprintSegment = (value: string): string => {
  return value
    .trim()
    .toLowerCase()
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<uuid>")
    .replace(/\d+/g, "<n>")
    .replace(/[^a-z0-9._:-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
};

/**
 * Registers an optional runtime log sink (e.g. rotating JSONL file writer in Node.js).
 * Pass `null` to clear the registered sink.
 *
 * @param sink - Callback invoked with each structured log entry.
 */
export const registerServerLogSink = (sink: ServerLogSink | null): void => {
  activeLogSink = sink;
};

/**
 * Safely extracts structured error fields from Error instances, Supabase/PostgREST
 * error objects, or arbitrary unknown values.
 *
 * @param error - Unknown error payload caught at runtime.
 * @returns Normalized error details safe for JSON serialization.
 */
export const extractErrorDetails = (error: unknown): ExtractedErrorDetails => {
  if (error instanceof Error) {
    const record = error as unknown as Record<string, unknown>;
    const code = typeof record.code === "string" ? record.code : undefined;
    const details = typeof record.details === "string" ? record.details : undefined;
    const hint = typeof record.hint === "string" ? record.hint : undefined;
    return {
      name: error.name,
      ...(code ? { code } : {}),
      message: truncateText(error.message || "Unknown error", MAX_MESSAGE_LENGTH),
      ...(details ? { details: truncateText(details, MAX_MESSAGE_LENGTH) } : {}),
      ...(hint ? { hint: truncateText(hint, MAX_MESSAGE_LENGTH) } : {}),
      ...(error.stack ? { stack: truncateText(error.stack, MAX_STACK_LENGTH) } : {}),
    };
  }

  if (typeof error === "object" && error !== null) {
    const record = error as Record<string, unknown>;
    const code =
      typeof record.code === "string" || typeof record.code === "number"
        ? String(record.code)
        : undefined;
    const message =
      typeof record.message === "string" && record.message.trim().length > 0
        ? record.message
        : safeJsonStringify(record);
    const details = typeof record.details === "string" ? record.details : undefined;
    const hint = typeof record.hint === "string" ? record.hint : undefined;
    const name = typeof record.name === "string" ? record.name : undefined;

    return {
      ...(name ? { name } : {}),
      ...(code ? { code } : {}),
      message: truncateText(message, MAX_MESSAGE_LENGTH),
      ...(details ? { details: truncateText(details, MAX_MESSAGE_LENGTH) } : {}),
      ...(hint ? { hint: truncateText(hint, MAX_MESSAGE_LENGTH) } : {}),
    };
  }

  return {
    message: truncateText(String(error ?? "Unknown error"), MAX_MESSAGE_LENGTH),
  };
};

/**
 * Builds a low-cardinality deterministic fingerprint to deduplicate recurring errors
 * across VictoriaLogs, JSONL log files, and automated Paperclip/GitHub issue triage.
 *
 * @param context - Operation/module context (e.g. `add_stock_item.movement`).
 * @param errorCode - Optional structured error code (e.g. Postgres `23514`).
 * @param message - Optional fallback message used when no errorCode is present.
 * @returns Stable fingerprint string.
 */
export const buildErrorFingerprint = (
  context: string,
  errorCode?: string,
  message?: string,
): string => {
  const safeContext = normalizeCodeSegment(context) || "unknown";
  const safeCode = errorCode ? normalizeCodeSegment(errorCode) : "";
  if (safeCode) {
    return `${SERVICE_NAME}:${safeContext}:${safeCode}`;
  }
  const safeMsg = message ? normalizeFingerprintSegment(message).slice(0, 48) : "error";
  return `${SERVICE_NAME}:${safeContext}:${safeMsg || "error"}`;
};

/**
 * Emits a structured JSON log entry to stdout/stderr and forwards it to any
 * registered runtime sink without throwing.
 *
 * @param level - Severity level (`info`, `warn`, `error`, `fatal`).
 * @param context - Short operational identifier (e.g. `server.http`, `mcp.auth`).
 * @param message - Human-readable summary message.
 * @param options - Optional error object and structured metadata.
 * @returns The emitted structured log entry.
 */
export const logServerEvent = (
  level: ServerLogLevel,
  context: string,
  message: string,
  options?: {
    error?: unknown;
    errorCode?: string;
    metadata?: Record<string, unknown>;
  },
): ServerLogEntry => {
  const extractedError = options?.error !== undefined ? extractErrorDetails(options.error) : undefined;
  const resolvedCode = options?.errorCode ?? extractedError?.code;
  const sanitizedMetadata = options?.metadata
    ? (sanitizeValue(options.metadata, new WeakSet<object>(), 0) as Record<string, unknown>)
    : undefined;
  const entry: ServerLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    service: SERVICE_NAME,
    context,
    message: truncateText(message, MAX_MESSAGE_LENGTH),
    ...(resolvedCode ? { errorCode: resolvedCode } : {}),
    fingerprint: buildErrorFingerprint(
      context,
      resolvedCode,
      extractedError?.message ?? message,
    ),
    ...(extractedError ? { error: extractedError } : {}),
    ...(sanitizedMetadata ? { metadata: sanitizedMetadata } : {}),
  };

  const serialized = safeJsonStringify(entry);
  if (level === "error" || level === "fatal") {
    console.error(serialized);
  } else if (level === "warn") {
    console.warn(serialized);
  } else {
    console.info(serialized);
  }

  if (activeLogSink) {
    try {
      activeLogSink(entry);
    } catch {
      // Never allow sink failures to disrupt application execution
    }
  }

  return entry;
};

/**
 * Convenience helper to emit a structured `error` (or `fatal`) log entry from an exception
 * or Supabase error object.
 *
 * @param context - Short operational identifier (e.g. `add_stock_item.movement`).
 * @param error - Raw error instance or Supabase error object.
 * @param metadata - Optional low-cardinality structured context.
 * @param level - Severity level, defaults to `"error"`.
 * @returns The emitted structured log entry.
 */
export const logServerError = (
  context: string,
  error: unknown,
  metadata?: Record<string, unknown>,
  level: "error" | "fatal" = "error",
): ServerLogEntry => {
  const extracted = extractErrorDetails(error);
  return logServerEvent(level, context, extracted.message, {
    error,
    errorCode: extracted.code,
    metadata,
  });
};
