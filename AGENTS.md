# AGENTS.md

Simple guidance for coding agents working in this repository.

## Repository setup

- Requirements: Node.js + npm
- Install dependencies:

```bash
npm install
```

## Local validation

This package is a Pi extension with entry point `index.ts`.

Run type checking:

```bash
npm run typecheck
```

Check what would be published:

```bash
npm pack --dry-run
npm publish --dry-run
```

Manual check with local package:

```bash
LINKUP_API_KEY="your-api-key" pi -e .
```

Then run Pi and invoke `linkup_search` or `linkup_fetch`.

## Code map

- `index.ts` — extension entry point, config/API key management, Linkup Search/Fetch API calls, tool + command registration
- `README.md` — user-facing install/configuration docs
- `CHANGELOG.md` — release history
- `package.json` — package metadata and Pi extension declaration

## Commit format

Prefer:

- Imperative mood
- Sentence case
- No prefix like `feat:` / `fix:` / `chore:`

Examples:

- `Add Linkup Search tool`
- `Document API key setup`
- `Improve fetch result formatting`

Keep commits focused (one logical change per commit).

## Release notes

- Package name: `@mjakl/pi-linkup-search`
- For user-visible changes, update `CHANGELOG.md`.
- For npm releases, bump the version (`npm version patch|minor|major`) and publish.
