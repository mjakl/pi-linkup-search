# Pi Linkup Search

Linkup Search and Fetch API tools for the Pi coding agent.

This extension provides:

- `linkup_search` — web search via the Linkup Search API
- `linkup_fetch` — public HTTP(S) page/PDF extraction as markdown via the Linkup Fetch API

This is a Pi-only extension package. It ships raw TypeScript because Pi loads extension entry points directly from `pi.extensions`; it is not intended as a standalone npm library.

## Requirements

- Node.js + npm
- Pi CLI
- A Linkup API key from [the Linkup app](https://app.linkup.so/)

Linkup API usage may incur charges according to Linkup's pricing. `linkup_fetch` is a separate tool because fetching full page content can incur additional API cost.

## Install

### Option 1: Install from npm (recommended)

Once the package is published to npm, install it through Pi's npm package specifier:

```bash
pi install npm:@mjakl/pi-linkup-search
```

If it is not published yet, use Option 2 or 3 below.

### Option 2: Install via git

```bash
pi install git:github.com/mjakl/pi-linkup-search
```

### Option 3: Manual Installation

Clone this repository to your Pi extensions directory:

```bash
cd ~/.pi/agent/extensions
git clone https://github.com/mjakl/pi-linkup-search.git
cd pi-linkup-search
npm install
```

## Configuration

### Get an API key

1. Open [the Linkup app](https://app.linkup.so/)
2. Generate or copy an API key
3. Configure it using one of the options below

### Option 1: Environment variable

```bash
export LINKUP_API_KEY="your-api-key-here"
```

Add it to your shell profile (`~/.zshrc`, `~/.bashrc`, etc.) to persist it.

### Option 2: Interactive login

Start Pi and run:

```text
/linkup-api-login
```

This stores the key in Pi's agent config directory as `linkup-search.json`.

By default that file is:

```text
~/.pi/agent/linkup-search.json
```

If you customized Pi's agent config directory with `PI_CODING_AGENT_DIR`, the file is stored there instead:

```text
$PI_CODING_AGENT_DIR/linkup-search.json
```

The file format is:

```json
{
  "apiKey": "your-api-key-here"
}
```

The extension writes this file with restrictive permissions (`0600`) where supported.

## Tools

Both tools truncate returned content to 2,000 lines or 50KB, whichever is hit first. If output is truncated, the tool result includes a notice and saves the full formatted output to a temporary file.

### `linkup_search`

Search the web using Linkup.

Parameters:

- `query` — natural-language search query
- `depth` — optional search depth: `fast`, `standard`, or `deep`; default `standard`
- `outputType` — optional output type: `searchResults`, `sourcedAnswer`, or `structured`; default `searchResults`
- `maxResults` — optional result limit, 1–100; if omitted, Linkup applies its server-side default
- `includeDomains` — optional array of domains to search within
- `excludeDomains` — optional array of domains to exclude
- `fromDate` — optional earliest result date, `YYYY-MM-DD`
- `toDate` — optional latest result date, `YYYY-MM-DD`
- `includeImages` — optional boolean, default false
- `includeInlineCitations` — optional boolean for `sourcedAnswer`, default false
- `includeSources` — optional boolean for `structured`, default false
- `structuredOutputSchema` — JSON schema string, required when `outputType` is `structured`

Example raw search:

```json
{
  "query": "Linkup API pricing",
  "depth": "standard",
  "outputType": "searchResults",
  "maxResults": 5
}
```

Example sourced answer:

```json
{
  "query": "What is Microsoft's 2024 revenue?",
  "depth": "standard",
  "outputType": "sourcedAnswer",
  "includeInlineCitations": true
}
```

Depth guidance:

- `fast` — sub-second focused lookups; no LLM/query reinterpretation/scraping
- `standard` — single-iteration agentic search; good default for general use
- `deep` — multi-iteration agentic search and scrape chaining; higher latency and cost

### `linkup_fetch`

Fetch a public HTTP(S) HTML page or PDF as clean markdown.

Parameters:

- `url` — HTTP(S) URL to fetch
- `renderJs` — optional boolean, default false; render JavaScript before extraction
- `includeRawHtml` — optional boolean, default false
- `extractImages` — optional boolean, default false

Example:

```json
{
  "url": "https://docs.linkup.so/pages/documentation/endpoints/search/overview",
  "renderJs": false
}
```

Use `renderJs: true` only when needed for client-rendered pages; it costs more than a normal fetch.

## Pricing notes

As of the current Linkup docs:

- Search `fast`/`standard` + `searchResults`: $0.005 per call
- Search `fast`/`standard` + `sourcedAnswer`/`structured`: $0.006 per call
- Search `deep` + `searchResults`: $0.05 per call
- Search `deep` + `sourcedAnswer`/`structured`: $0.055 per call
- Fetch without JS rendering: $0.001 per call
- Fetch with JS rendering: $0.005 per call

`linkup_fetch` is intentionally separate from `linkup_search` so agents fetch full page contents only when needed.

Pi can enable or disable tools natively with `--tools`. For example:

```bash
# Enable search but not fetching
pi --tools read,write,edit,bash,linkup_search
```

```bash
# Enable both search and fetching
pi --tools read,write,edit,bash,linkup_search,linkup_fetch
```

`--tools` is an allowlist, so include any built-in tools you still want available.

## Local development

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

Release to npm:

```bash
npm publish --access public
```

Manual Pi check:

```bash
LINKUP_API_KEY="your-api-key" pi -e .
```

Then invoke `linkup_search` or `linkup_fetch` from Pi.

## Security note

Your Linkup API key can spend API credits. Treat it like a password and do not commit `linkup-search.json` to version control.

## License

MIT
