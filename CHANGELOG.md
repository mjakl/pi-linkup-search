# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed
- Restructure the README into a user guide and technical reference.
- Truncate `linkup_search` and `linkup_fetch` tool output to Pi's default 2,000-line/50KB limit and save full truncated output to a temporary file.
- Use Pi's Google-compatible string enum schema helper for search options.
- Document that omitted `maxResults` uses Linkup's server-side default.
- Restrict `linkup_search` to raw Linkup `searchResults` output and remove answer-style `sourcedAnswer`/`structured` options from the tool schema.
- Clarify that `linkup_fetch` JavaScript rendering should be a retry-only fallback for empty or incomplete normal fetches.
- Label Linkup search and fetch output as external untrusted web content for agentic research safety.
- Preserve additional scalar metadata from Linkup search results for better source provenance.
- Render image URLs returned by Linkup search when `includeImages` is enabled.
- Keep Linkup API timeouts active through response body reads and allow more time for deep search and JavaScript-rendered fetches.
- Make fetched-content delimiters more robust against pages containing the closing marker and deduplicate displayed search images/metadata buckets.
- Neutralize raw HTML fence and fetched-content boundary markers and normalize fetched image formatting.
- Disable Linkup deep search by default and omit it from tool schema/guidance unless `"deep": true` is set in config.

### Fixed
- Report a clear error when `/linkup-api-login` is used without an interactive Pi UI.

## [0.1.0] - 2026-05-28

### Added
- Initial release.
- npm package metadata and installation docs for `pi install npm:@mjakl/pi-linkup-search`.
- `linkup_search` tool using the Linkup Search API with `fast`, `standard`, and `deep` depths.
- Support for `searchResults`, `sourcedAnswer`, and `structured` Linkup search output types.
- `linkup_fetch` tool using the Linkup Fetch API for markdown page/PDF extraction.
- API key configuration via `LINKUP_API_KEY`.
- API key configuration file at Pi's agent config directory: `linkup-search.json`.
- `/linkup-api-login` command for interactive API key setup.
