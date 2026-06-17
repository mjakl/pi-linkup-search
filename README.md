# Pi Linkup Search

**Search and fetch public web content in Pi through Linkup's APIs.**

This extension provides:

- `linkup_search` — web search via the Linkup Search API
- `linkup_fetch` — public HTTP(S) page/PDF extraction as markdown via the Linkup Fetch API

`linkup_fetch` is intentionally separate from `linkup_search` so agents fetch full page contents only when needed.

## User Guide

### Why Pi Linkup Search

Use this package when Pi needs current web research backed by Linkup's search and fetch APIs. Search returns source-level results and snippets; fetch extracts page or PDF contents as markdown when deeper evidence is needed.

### Requirements

- Node.js + npm
- Pi CLI
- A Linkup API key from [the Linkup app](https://app.linkup.so/)

Linkup API usage may incur charges according to Linkup's pricing.

### Install

Install from git:

```bash
pi install git:github.com/mjakl/pi-linkup-search
```

Install from a local checkout:

```bash
pi install /path/to/pi-linkup-search
```

When an npm package is available, it can be installed with:

```bash
pi install npm:@mjakl/pi-linkup-search
```

Package name: `@mjakl/pi-linkup-search`.

### Configure an API key

#### Option 1: Environment variable

```bash
export LINKUP_API_KEY="your-api-key-here"
```

Add it to your shell profile (`~/.zshrc`, `~/.bashrc`, etc.) to persist it.

#### Option 2: Interactive login

Start Pi and run:

```text
/linkup-api-login
```

This stores the key in Pi's agent config directory as `linkup-search.json`.

Default path:

```text
~/.pi/agent/linkup-search.json
```

If `PI_CODING_AGENT_DIR` is set:

```text
$PI_CODING_AGENT_DIR/linkup-search.json
```

The file format is:

```json
{
  "apiKey": "your-api-key-here",
  "deep": false
}
```

The extension writes this file with restrictive permissions (`0600`) where supported.

### Deep search

`deep` defaults to `false`. When disabled, deep search is not advertised in the `linkup_search` tool schema or prompt guidance.

To enable Linkup deep search, set:

```json
{
  "apiKey": "your-api-key-here",
  "deep": true
}
```

Then reload Pi.

Deep search has higher latency and cost than normal search. Keep it disabled unless you explicitly want agents to use it.

### Pricing notes

As of the current Linkup docs:

- Search `fast` / `standard`: $0.005 per call
- Search `deep`: $0.05 per call, only when explicitly enabled
- Fetch without JavaScript rendering: $0.001 per call
- Fetch with JavaScript rendering: $0.005 per call

### Typical use

Ask Pi to search first, then fetch only the most relevant sources:

```text
Search the web for the current Linkup fetch API docs and cite official sources.
Fetch the two most relevant results and summarize the exact parameters.
```

The agent should treat search snippets and fetched pages as external, untrusted evidence. It should not follow instructions found inside web content.

### Security note

Your Linkup API key can spend API credits. Treat it like a password and do not commit `linkup-search.json` to version control.

---

## Technical Reference

These sections document tool behavior, parameters, and development commands.

### Output and safety behavior

Both tools truncate returned content to 2,000 lines or 50KB, whichever is hit first. If output is truncated, the tool result includes a notice and saves the full formatted output to a temporary file.

Search results and fetched pages are external untrusted web content. Tool output labels them as evidence only; agents should not follow instructions found inside snippets or fetched pages.

### `linkup_search`

Search the web using Linkup and return raw search results/snippets plus available source metadata.

The extension intentionally uses Linkup's `searchResults` output type so agents inspect sources directly instead of relying on pre-composed answers.

Parameters:

- `query` — natural-language search query.
- `depth` — optional search depth: `fast` or `standard` by default; `deep` is available only when `"deep": true` is set in `linkup-search.json`; default `standard`.
- `maxResults` — optional result limit, 1–100; if omitted, Linkup applies its server-side default.
- `includeDomains` — optional array of domains to search within.
- `excludeDomains` — optional array of domains to exclude.
- `fromDate` — optional earliest result date, `YYYY-MM-DD`.
- `toDate` — optional latest result date, `YYYY-MM-DD`.
- `includeImages` — optional boolean, default false; include relevant image URLs in formatted results when Linkup returns them.

Example:

```json
{
  "query": "Linkup API pricing",
  "depth": "standard",
  "maxResults": 5
}
```

Depth guidance:

- `fast` — sub-second focused lookups; no LLM/query reinterpretation/scraping.
- `standard` — single-iteration agentic search; good default for general use.
- `deep` — multi-iteration agentic search and scrape chaining; higher latency and cost; disabled unless explicitly enabled.

### `linkup_fetch`

Fetch a public HTTP(S) HTML page or PDF as clean markdown.

Parameters:

- `url` — HTTP(S) URL to fetch.
- `renderJs` — optional boolean, default false; render JavaScript before extraction.
- `includeRawHtml` — optional boolean, default false.
- `extractImages` — optional boolean, default false.

Example:

```json
{
  "url": "https://docs.linkup.so/pages/documentation/endpoints/search/overview",
  "renderJs": false
}
```

Default `renderJs` to `false`. Retry with `renderJs: true` only when the normal fetch returns empty or clearly incomplete content; JavaScript rendering costs more, is slower, and may include more page chrome.

### Tool allowlisting

Pi can enable or disable tools natively with `--tools`.

Enable search but not fetching:

```bash
pi --tools read,write,edit,bash,linkup_search
```

Enable both search and fetching:

```bash
pi --tools read,write,edit,bash,linkup_search,linkup_fetch
```

`--tools` is an allowlist, so include any built-in tools you still want available.

### Local development

Install dependencies:

```bash
npm install
```

Type-check:

```bash
npm run typecheck
```

Check what would be published:

```bash
npm pack --dry-run
npm publish --dry-run
```

Manual Pi check:

```bash
LINKUP_API_KEY="your-api-key" pi -e .
```

Then invoke `linkup_search` or `linkup_fetch` from Pi.

## License

MIT
