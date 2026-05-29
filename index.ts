import {
  DEFAULT_MAX_BYTES,
  DEFAULT_MAX_LINES,
  formatSize,
  getAgentDir,
  truncateHead,
  type ExtensionAPI,
  type TruncationResult,
} from "@earendil-works/pi-coding-agent";
import { StringEnum } from "@earendil-works/pi-ai";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const CONFIG_FILE = path.join(getAgentDir(), "linkup-search.json");
const LINKUP_API_BASE_URL = "https://api.linkup.so/v1";

type SearchDepth = "fast" | "standard" | "deep";
type SearchOutputType = "searchResults" | "sourcedAnswer" | "structured";

interface LinkupConfig {
  apiKey?: string;
}

interface LinkupSearchResult {
  name?: string;
  title?: string;
  url?: string;
  content?: string;
  snippet?: string;
  favicon?: string;
  type?: string;
  [key: string]: unknown;
}

interface LinkupSource {
  name?: string;
  title?: string;
  url?: string;
  snippet?: string;
  content?: string;
  [key: string]: unknown;
}

interface LinkupSearchResponse {
  results?: LinkupSearchResult[];
  sources?: LinkupSource[];
  answer?: string;
  [key: string]: unknown;
}

interface LinkupFetchResponse {
  markdown?: string;
  rawHtml?: string;
  images?: Array<{ alt?: string; url?: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

interface LinkupApiErrorBody {
  error?: unknown;
  errors?: unknown;
  message?: unknown;
  detail?: unknown;
  [key: string]: unknown;
}

interface TruncatedOutput {
  text: string;
  truncation?: TruncationResult;
  fullOutputPath?: string;
}

function loadConfig(): LinkupConfig {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, "utf-8")) as LinkupConfig;
    }
  } catch {
    // Ignore malformed or unreadable config files; the tool will report missing auth.
  }
  return {};
}

function saveConfig(config: LinkupConfig): void {
  const dir = path.dirname(CONFIG_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), { mode: 0o600 });

  try {
    fs.chmodSync(CONFIG_FILE, 0o600);
  } catch {
    // Best effort only. Some platforms/filesystems do not support POSIX modes.
  }
}

function normalizeApiKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  return trimmed.toLowerCase().startsWith("bearer ") ? trimmed.slice(7).trim() : trimmed;
}

function requireValidApiKey(apiKey: string): string {
  const normalized = normalizeApiKey(apiKey);
  if (normalized.length < 10) {
    throw new Error("Invalid Linkup API key format");
  }
  return normalized;
}

function getApiKey(): string | undefined {
  const envApiKey = process.env.LINKUP_API_KEY;
  if (envApiKey?.trim()) return normalizeApiKey(envApiKey);

  const configApiKey = loadConfig().apiKey;
  if (configApiKey?.trim()) return normalizeApiKey(configApiKey);

  return undefined;
}

function setApiKey(apiKey: string): void {
  saveConfig({ apiKey: requireValidApiKey(apiKey) });
}

function clampInteger(value: unknown, defaultValue: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return defaultValue;
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

function boolValue(value: unknown, defaultValue = false): boolean {
  return typeof value === "boolean" ? value : defaultValue;
}

function stringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const strings = value.map((item) => String(item).trim()).filter(Boolean);
  return strings.length > 0 ? strings : undefined;
}

function unknownToString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function extractErrorMessage(body: LinkupApiErrorBody | undefined, fallback: string): string {
  if (!body) return fallback;

  const message = unknownToString(body.message) ?? unknownToString(body.detail);
  if (message) return message;

  if (typeof body.error === "string") return body.error;
  if (body.error && typeof body.error === "object") {
    const error = body.error as Record<string, unknown>;
    const errorMessage = unknownToString(error.message) ?? unknownToString(error.detail) ?? unknownToString(error.code);
    if (errorMessage) return errorMessage;
  }

  if (Array.isArray(body.errors) && body.errors.length > 0) {
    const firstError = body.errors[0] as Record<string, unknown> | string;
    if (typeof firstError === "string") return firstError;
    const errorMessage = unknownToString(firstError.message) ?? unknownToString(firstError.detail) ?? unknownToString(firstError.code);
    if (errorMessage) return errorMessage;
  }

  return fallback;
}

async function linkupPost<T>(
  endpoint: string,
  apiKey: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
  timeoutMs = 30_000
): Promise<T> {
  const timeoutController = new AbortController();
  const timeout = setTimeout(() => timeoutController.abort(), timeoutMs);
  const requestSignal = signal ? AbortSignal.any([signal, timeoutController.signal]) : timeoutController.signal;

  let response: Response;
  try {
    response = await fetch(`${LINKUP_API_BASE_URL}${endpoint}`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      body: JSON.stringify(body),
      signal: requestSignal,
    });
  } catch (err) {
    if (timeoutController.signal.aborted) {
      throw new Error(`Linkup API request timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  let parsed: unknown;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
  }

  if (!response.ok) {
    const errorBody = parsed && typeof parsed === "object" ? parsed as LinkupApiErrorBody : undefined;
    const message = extractErrorMessage(errorBody, response.statusText || `HTTP ${response.status}`);

    if (response.status === 401) {
      throw new Error("Invalid Linkup API key");
    }
    if (response.status === 403) {
      throw new Error(`Linkup API access forbidden: ${message}`);
    }
    if (response.status === 429) {
      throw new Error(`Linkup API rate limit or credit limit exceeded: ${message}`);
    }

    throw new Error(`Linkup API HTTP ${response.status}: ${message}`);
  }

  return parsed as T;
}

async function linkupSearch(
  query: string,
  apiKey: string,
  depth: SearchDepth,
  outputType: SearchOutputType,
  maxResults: number | undefined,
  includeDomains: string[] | undefined,
  excludeDomains: string[] | undefined,
  fromDate: string | undefined,
  toDate: string | undefined,
  includeImages: boolean,
  includeInlineCitations: boolean,
  includeSources: boolean,
  structuredOutputSchema: string | undefined,
  signal?: AbortSignal
): Promise<LinkupSearchResponse> {
  const body: Record<string, unknown> = {
    q: query,
    depth,
    outputType,
  };

  if (maxResults !== undefined) body.maxResults = maxResults;
  if (includeDomains) body.includeDomains = includeDomains;
  if (excludeDomains) body.excludeDomains = excludeDomains;
  if (fromDate) body.fromDate = fromDate;
  if (toDate) body.toDate = toDate;
  if (includeImages) body.includeImages = true;
  if (includeInlineCitations && outputType === "sourcedAnswer") body.includeInlineCitations = true;
  if (includeSources && outputType === "structured") body.includeSources = true;
  if (structuredOutputSchema && outputType === "structured") body.structuredOutputSchema = structuredOutputSchema;

  return linkupPost<LinkupSearchResponse>("/search", apiKey, body, signal, depth === "deep" ? 60_000 : 30_000);
}

async function linkupFetch(
  url: string,
  apiKey: string,
  renderJs: boolean,
  includeRawHtml: boolean,
  extractImages: boolean,
  signal?: AbortSignal
): Promise<LinkupFetchResponse> {
  return linkupPost<LinkupFetchResponse>("/fetch", apiKey, {
    url,
    renderJs,
    includeRawHtml,
    extractImages,
  }, signal, renderJs ? 45_000 : 30_000);
}

function normalizeFetchUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) throw new Error("URL cannot be empty");

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid URL: ${trimmed}`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Linkup Fetch supports HTTP(S) URLs: ${trimmed}`);
  }

  return parsed.toString();
}

function normalizeDepth(value: unknown): SearchDepth {
  if (value === "fast" || value === "standard" || value === "deep") return value;
  return "standard";
}

function normalizeOutputType(value: unknown): SearchOutputType {
  if (value === "searchResults" || value === "sourcedAnswer" || value === "structured") return value;
  return "searchResults";
}

function formatSearchResultItem(result: LinkupSearchResult | LinkupSource, index: number): string {
  const title = result.name?.trim() || result.title?.trim() || result.url?.trim() || "Untitled result";
  const snippet = result.content?.trim() || result.snippet?.trim();
  let output = `### ${index}. ${title}\n`;
  if (result.url) output += `**URL:** ${result.url}\n`;
  if ("type" in result && typeof result.type === "string" && result.type.trim()) output += `**Type:** ${result.type}\n`;
  if (snippet) output += `${snippet}\n`;
  return output.trim();
}

function formatSearchResults(response: LinkupSearchResponse): string {
  let output = "";

  if (typeof response.answer === "string" && response.answer.trim()) {
    output += `## Answer\n\n${response.answer.trim()}\n\n`;
  }

  const results = Array.isArray(response.results) ? response.results : [];
  const sources = Array.isArray(response.sources) ? response.sources : [];

  if (results.length > 0) {
    output += "## Search Results\n\n";
    output += results.map((result, i) => formatSearchResultItem(result, i + 1)).join("\n\n");
    output += "\n\n";
  }

  if (sources.length > 0) {
    output += "## Sources\n\n";
    output += sources.map((source, i) => formatSearchResultItem(source, i + 1)).join("\n\n");
    output += "\n\n";
  }

  if (!output.trim()) {
    const reserved = new Set(["results", "sources", "answer"]);
    const extraKeys = Object.keys(response).filter((key) => !reserved.has(key));
    if (extraKeys.length > 0) {
      output = `## Structured Response\n\n\`\`\`json\n${JSON.stringify(response, null, 2)}\n\`\`\``;
    }
  }

  return output.trim() || "No search results found.";
}

function formatFetchResult(url: string, response: LinkupFetchResponse): string {
  let output = `## Fetched Page\n\n**URL:** ${url}\n\n`;

  if (response.markdown?.trim()) {
    output += `${response.markdown.trim()}\n\n`;
  } else {
    output += "_No markdown content returned._\n\n";
  }

  if (Array.isArray(response.images) && response.images.length > 0) {
    output += "## Images\n\n";
    for (const image of response.images) {
      const alt = image.alt ? ` (${image.alt})` : "";
      if (image.url) output += `- ${image.url}${alt}\n`;
    }
    output += "\n";
  }

  if (response.rawHtml?.trim()) {
    output += `## Raw HTML\n\n\`\`\`html\n${response.rawHtml.trim()}\n\`\`\`\n`;
  }

  return output.trim();
}

function truncateToolOutput(output: string, tempPrefix: string): TruncatedOutput {
  const truncation = truncateHead(output, {
    maxLines: DEFAULT_MAX_LINES,
    maxBytes: DEFAULT_MAX_BYTES,
  });

  if (!truncation.truncated) {
    return { text: output };
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), `${tempPrefix}-`));
  const fullOutputPath = path.join(tempDir, "output.md");
  fs.writeFileSync(fullOutputPath, output, { encoding: "utf-8", mode: 0o600 });

  try {
    fs.chmodSync(fullOutputPath, 0o600);
  } catch {
    // Best effort only. Some platforms/filesystems do not support POSIX modes.
  }

  const omittedLines = truncation.totalLines - truncation.outputLines;
  const omittedBytes = truncation.totalBytes - truncation.outputBytes;
  let text = truncation.content.trimEnd();
  text += `\n\n[Output truncated: showing ${truncation.outputLines} of ${truncation.totalLines} lines`;
  text += ` (${formatSize(truncation.outputBytes)} of ${formatSize(truncation.totalBytes)}).`;
  text += ` ${omittedLines} lines (${formatSize(omittedBytes)}) omitted.`;
  text += ` Full output saved to: ${fullOutputPath}]`;

  return { text, truncation, fullOutputPath };
}

function previewText(text: string, maxLength = 300): string {
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "linkup_search",
    label: "Linkup Search",
    description: `Search the web using the Linkup Search API. Output is truncated to ${DEFAULT_MAX_LINES} lines or ${formatSize(DEFAULT_MAX_BYTES)} (whichever is hit first).`,
    promptSnippet: "linkup_search: Search the web using Linkup. Supports fast, standard, and deep depths plus searchResults, sourcedAnswer, or structured output.",
    promptGuidelines: [
      "Use linkup_search when current web search results would help answer the user's request.",
      "For linkup_search, default to standard/searchResults for general search. Use fast for simple focused lookups and deep only when broader multi-step coverage is worth the higher cost.",
      "linkup_search returns snippets or sourced answers; use linkup_fetch for full page markdown when needed.",
    ],
    parameters: Type.Object({
      query: Type.String({ description: "Natural-language search query" }),
      depth: Type.Optional(StringEnum(["fast", "standard", "deep"] as const, {
        description: "Search depth: fast (<1s focused), standard (agentic), or deep (multi-iteration); default: standard",
      })),
      outputType: Type.Optional(StringEnum(["searchResults", "sourcedAnswer", "structured"] as const, {
        description: "Output type; default: searchResults",
      })),
      maxResults: Type.Optional(Type.Number({
        description: "Maximum number of results to return; if omitted, Linkup applies its server-side default",
        minimum: 1,
        maximum: 100,
      })),
      includeDomains: Type.Optional(Type.Array(Type.String(), {
        description: "Only search these domains (up to 100)",
        maxItems: 100,
      })),
      excludeDomains: Type.Optional(Type.Array(Type.String(), {
        description: "Exclude these domains (up to 100)",
        maxItems: 100,
      })),
      fromDate: Type.Optional(Type.String({ description: "Earliest result date, YYYY-MM-DD" })),
      toDate: Type.Optional(Type.String({ description: "Latest result date, YYYY-MM-DD" })),
      includeImages: Type.Optional(Type.Boolean({ description: "Include relevant images; default: false" })),
      includeInlineCitations: Type.Optional(Type.Boolean({ description: "Include inline citations for sourcedAnswer output; default: false" })),
      includeSources: Type.Optional(Type.Boolean({ description: "Include sources for structured output; default: false" })),
      structuredOutputSchema: Type.Optional(Type.String({ description: "JSON schema string required when outputType is structured" })),
    }),

    async execute(_toolCallId, params, signal, onUpdate, _ctx) {
      if (!params.query?.trim()) {
        throw new Error("Query cannot be empty");
      }

      const apiKey = getApiKey();
      if (!apiKey) {
        throw new Error("No Linkup API key configured. Set LINKUP_API_KEY or use /linkup-api-login.");
      }

      const depth = normalizeDepth(params.depth);
      const outputType = normalizeOutputType(params.outputType);
      const maxResults = typeof params.maxResults === "number" ? clampInteger(params.maxResults, 10, 1, 100) : undefined;

      if (outputType === "structured" && !params.structuredOutputSchema?.trim()) {
        throw new Error("structuredOutputSchema is required when outputType is structured");
      }

      onUpdate?.({
        content: [{ type: "text", text: `Searching Linkup (${depth}/${outputType}) for \"${params.query}\"...` }],
        details: {},
      });

      try {
        const response = await linkupSearch(
          params.query,
          apiKey,
          depth,
          outputType,
          maxResults,
          stringArray(params.includeDomains),
          stringArray(params.excludeDomains),
          unknownToString(params.fromDate),
          unknownToString(params.toDate),
          boolValue(params.includeImages),
          boolValue(params.includeInlineCitations),
          boolValue(params.includeSources),
          unknownToString(params.structuredOutputSchema),
          signal
        );
        const formattedOutput = formatSearchResults(response);
        const output = truncateToolOutput(formattedOutput, "pi-linkup-search");
        const resultCount = Array.isArray(response.results) ? response.results.length : 0;
        const sourceCount = Array.isArray(response.sources) ? response.sources.length : 0;

        return {
          content: [{ type: "text", text: output.text }],
          details: {
            query: params.query,
            depth,
            outputType,
            resultCount,
            sourceCount,
            hasAnswer: typeof response.answer === "string" && response.answer.trim().length > 0,
            truncated: Boolean(output.truncation?.truncated),
            truncation: output.truncation,
            fullOutputPath: output.fullOutputPath,
          },
        };
      } catch (err) {
        const isAbort = err instanceof Error && err.name === "AbortError";
        if (isAbort) {
          return {
            content: [{ type: "text", text: "Search cancelled." }],
            details: { cancelled: true },
          };
        }

        const message = err instanceof Error ? err.message : String(err);
        throw new Error(message);
      }
    },

    renderCall(args, theme) {
      const query = String(args.query ?? "");
      const display = query.length > 50 ? `${query.slice(0, 47)}...` : query;
      const depth = String(args.depth ?? "standard");
      return new Text(
        theme.fg("toolTitle", theme.bold("linkup_search ")) +
        theme.fg("muted", `[${depth}] `) +
        theme.fg("accent", `"${display}"`),
        0, 0
      );
    },

    renderResult(result, { expanded, isPartial }, theme, context) {
      const details = result.details as {
        resultCount?: number;
        sourceCount?: number;
        depth?: string;
        outputType?: string;
        hasAnswer?: boolean;
        truncated?: boolean;
        fullOutputPath?: string;
        cancelled?: boolean;
      };

      if (isPartial) {
        return new Text(theme.fg("accent", "Searching..."), 0, 0);
      }

      if (details?.cancelled) {
        return new Text(theme.fg("muted", "Cancelled"), 0, 0);
      }

      if (context.isError) {
        const errorText = result.content.find(c => c.type === "text")?.text || "Unknown error";
        return new Text(theme.fg("error", `Error: ${errorText}`), 0, 0);
      }

      let statusLine = theme.fg("success", pluralize(details?.resultCount ?? 0, "result"));
      if ((details?.sourceCount ?? 0) > 0) {
        statusLine += theme.fg("muted", `, ${pluralize(details?.sourceCount ?? 0, "source")}`);
      }
      if (details?.hasAnswer) {
        statusLine += theme.fg("muted", ", answer");
      }
      if (details?.truncated) {
        statusLine += theme.fg("warning", ", truncated");
      }
      if (details?.depth || details?.outputType) {
        statusLine += theme.fg("dim", ` (${details?.depth ?? "standard"}/${details?.outputType ?? "searchResults"})`);
      }

      if (!expanded) {
        return new Text(statusLine, 0, 0);
      }

      const textContent = result.content.find(c => c.type === "text")?.text || "";
      let expandedText = statusLine + "\n" + theme.fg("dim", previewText(textContent));
      if (details?.fullOutputPath) {
        expandedText += "\n" + theme.fg("dim", `Full output: ${details.fullOutputPath}`);
      }
      return new Text(expandedText, 0, 0);
    },
  });

  pi.registerTool({
    name: "linkup_fetch",
    label: "Linkup Fetch",
    description: `Fetch page contents as markdown using the Linkup Fetch API. Output is truncated to ${DEFAULT_MAX_LINES} lines or ${formatSize(DEFAULT_MAX_BYTES)} (whichever is hit first).`,
    promptSnippet: "linkup_fetch: Fetch a public HTTP(S) page or PDF as clean markdown using Linkup Fetch.",
    promptGuidelines: [
      "Use linkup_fetch when full page markdown is needed after search results or when the user asks to fetch page contents.",
      "linkup_fetch supports public HTTP(S) HTML/PDF URLs. Set renderJs only for pages that need JavaScript rendering because it costs more.",
    ],
    parameters: Type.Object({
      url: Type.String({ description: "HTTP(S) URL to fetch" }),
      renderJs: Type.Optional(Type.Boolean({ description: "Render JavaScript before extraction; default: false" })),
      includeRawHtml: Type.Optional(Type.Boolean({ description: "Include original HTML in response; default: false" })),
      extractImages: Type.Optional(Type.Boolean({ description: "Extract image URLs; default: false" })),
    }),

    async execute(_toolCallId, params, signal, onUpdate, _ctx) {
      const apiKey = getApiKey();
      if (!apiKey) {
        throw new Error("No Linkup API key configured. Set LINKUP_API_KEY or use /linkup-api-login.");
      }

      const url = normalizeFetchUrl(String(params.url ?? ""));
      const renderJs = boolValue(params.renderJs);
      const includeRawHtml = boolValue(params.includeRawHtml);
      const extractImages = boolValue(params.extractImages);

      onUpdate?.({
        content: [{ type: "text", text: `Fetching page with Linkup${renderJs ? " (JS rendered)" : ""}: ${url}` }],
        details: {},
      });

      try {
        const response = await linkupFetch(url, apiKey, renderJs, includeRawHtml, extractImages, signal);
        const formattedOutput = formatFetchResult(url, response);
        const output = truncateToolOutput(formattedOutput, "pi-linkup-fetch");
        const imageCount = Array.isArray(response.images) ? response.images.length : 0;

        return {
          content: [{ type: "text", text: output.text }],
          details: {
            url,
            renderJs,
            includeRawHtml,
            imageCount,
            hasMarkdown: typeof response.markdown === "string" && response.markdown.trim().length > 0,
            truncated: Boolean(output.truncation?.truncated),
            truncation: output.truncation,
            fullOutputPath: output.fullOutputPath,
          },
        };
      } catch (err) {
        const isAbort = err instanceof Error && err.name === "AbortError";
        if (isAbort) {
          return {
            content: [{ type: "text", text: "Fetch cancelled." }],
            details: { cancelled: true },
          };
        }

        const message = err instanceof Error ? err.message : String(err);
        throw new Error(message);
      }
    },

    renderCall(args, theme) {
      const url = String(args.url ?? "");
      const display = url.length > 50 ? `${url.slice(0, 47)}...` : url;
      return new Text(
        theme.fg("toolTitle", theme.bold("linkup_fetch ")) +
        theme.fg("accent", display),
        0, 0
      );
    },

    renderResult(result, { expanded, isPartial }, theme, context) {
      const details = result.details as {
        imageCount?: number;
        renderJs?: boolean;
        hasMarkdown?: boolean;
        truncated?: boolean;
        fullOutputPath?: string;
        cancelled?: boolean;
      };

      if (isPartial) {
        return new Text(theme.fg("accent", "Fetching..."), 0, 0);
      }

      if (details?.cancelled) {
        return new Text(theme.fg("muted", "Cancelled"), 0, 0);
      }

      if (context.isError) {
        const errorText = result.content.find(c => c.type === "text")?.text || "Unknown error";
        return new Text(theme.fg("error", `Error: ${errorText}`), 0, 0);
      }

      let statusLine = theme.fg(details?.hasMarkdown ? "success" : "warning", details?.hasMarkdown ? "Fetched markdown" : "No markdown");
      if ((details?.imageCount ?? 0) > 0) {
        statusLine += theme.fg("muted", `, ${pluralize(details?.imageCount ?? 0, "image")}`);
      }
      if (details?.truncated) {
        statusLine += theme.fg("warning", ", truncated");
      }
      if (details?.renderJs) {
        statusLine += theme.fg("dim", " (JS rendered)");
      }

      if (!expanded) {
        return new Text(statusLine, 0, 0);
      }

      const textContent = result.content.find(c => c.type === "text")?.text || "";
      let expandedText = statusLine + "\n" + theme.fg("dim", previewText(textContent));
      if (details?.fullOutputPath) {
        expandedText += "\n" + theme.fg("dim", `Full output: ${details.fullOutputPath}`);
      }
      return new Text(expandedText, 0, 0);
    },
  });

  pi.registerCommand("linkup-api-login", {
    description: "Set Linkup API key for Linkup search/fetch tools",
    handler: async (_args, ctx) => {
      if (!ctx.hasUI) {
        throw new Error("Interactive Linkup API login requires Pi UI. Set LINKUP_API_KEY instead.");
      }

      const currentApiKey = getApiKey();

      const apiKey = await ctx.ui.input(
        "Enter your Linkup API key:",
        currentApiKey ? "Current API key set (enter new key to change)" : "Get a key from https://app.linkup.so/"
      );

      if (!apiKey) {
        ctx.ui.notify("Linkup API login cancelled", "warning");
        return;
      }

      try {
        setApiKey(apiKey);
        ctx.ui.notify(`Linkup API key saved to ${CONFIG_FILE}`, "info");
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        ctx.ui.notify(`Failed to save Linkup API key: ${message}`, "error");
      }
    },
  });
}
