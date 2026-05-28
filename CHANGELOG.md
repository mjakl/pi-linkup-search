# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
