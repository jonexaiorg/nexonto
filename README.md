<p align="center">
  <img src="apps/web/public/assets/Jonex-logo.svg" alt="NEXONTO" width="420" />
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

# NEXONTO

NEXONTO is a lightweight visual ontology modeling studio. Its web application is built with React, React Flow, and Vite; its API is built with Fastify. Domains, ontology models, canvas layouts, revisions, and limited document backups are stored in a single SQLite database.

The current version supports domain management, strict Ontology Schema v1 YAML import and export, entity/attribute/relation/constraint modeling, Undo/Redo, automatic layout, explicit saving, English and Simplified Chinese interfaces, and optional AI-assisted proposal generation with human review.


<p align="center">
  <img src="apps\web\public\assets\ScreenShot_1.png" alt="NEXONTO" width="100%" />
</p>

## Quick Start

### 1. Prerequisites

- Windows, Linux, or macOS
- Node.js 24 or later
- The npm version bundled with your Node.js installation

Check the installed versions:

```powershell
node --version
npm --version
```

### 2. Install dependencies

Run the following command from the repository root. The repository includes `package-lock.json`, so `npm ci` is recommended for a reproducible installation:

```powershell
npm ci
```

Use `npm install` only when intentionally updating dependencies or the lockfile.

### 3. Start the development environment

Core modeling does not require AI configuration. Open two terminals with the repository root as the working directory.

Terminal 1 — start the Fastify API and SQLite service:

```powershell
npm run dev:server
```

Terminal 2 — start the Vite web application:

```powershell
npm run dev:web
```

Open:

- Web application: <http://127.0.0.1:5173>
- API health check: <http://127.0.0.1:3000/api/health>

You can check the API from PowerShell:

```powershell
(Invoke-RestMethod "http://127.0.0.1:3000/api/health").status
```

The expected output is `ok`. During development, Vite proxies `/api` to `http://127.0.0.1:3000`.

### 4. Run the production build

Build the web application and server first:

```powershell
npm run build
```

Then start the compiled server:

```powershell
npm start
```

Open <http://127.0.0.1:3000>. Fastify serves both the built web assets and the API, so Vite and a separate database service are not required in production mode.

> `npm start` does not build the application. Run `npm run build` before the first production start and after code changes.

## First Use

1. Open the domain management page.
2. Select **Create domain**, or import an existing NEXONTO Ontology Schema v1 YAML file.
3. Open the model editor and add entities, attributes, relations, and constraints.
4. Arrange the canvas manually or use automatic layout. Select **Save** when the working copy should be persisted.
5. Select **Export YAML** to run export checks. Resolve blocking issues or confirm non-blocking warnings before downloading the file.
6. If AI is configured, open **AI Assist**, confirm the context, generate a proposal, and review the proposed items before applying them.

The interface defaults to English and can be switched to Simplified Chinese from the top-right language control.

## Core Capabilities

- Create, edit, duplicate, delete, search, and sort domains
- Model entities, attributes, directed relations, and four constraint types
- Attribute types: `string`, `number`, `integer`, `boolean`, `date`, `datetime`, and `enum`
- Constraints: `required_attribute`, `unique_attribute`, `value_range`, and `relation_cardinality`
- React Flow canvas with Dagre automatic layout
- Explicit Save, 50-step Undo/Redo history, and revision conflict detection
- Strict Ontology Schema v1 YAML import and checked YAML export
- SQLite persistence with limited per-domain document backups
- English and Simplified Chinese interfaces
- Optional AI Assist for ontology proposals, human selection, and atomic application to the working copy

## YAML Import and Export

NEXONTO's supported interchange format is **Ontology Schema v1 YAML** (`.yaml` or `.yml`). JSON import/export is not currently part of the product contract.

Import is strict and includes the following safeguards:

- Maximum input size: 1 MiB
- Maximum 2,000 entries in each top-level collection
- Unknown fields, duplicate YAML keys, duplicate names, dangling references, and invalid constraint combinations are rejected
- Primary-key attributes must also be required
- Enum values and value-range constraints must match compatible attribute types
- Internal IDs and default canvas positions are regenerated after import

The portable YAML contains `version`, the technical domain ID, entity types, relation types, constraints, and disambiguation settings. It intentionally excludes the domain display name and description, internal IDs, revision, save timestamp, canvas positions, and viewport. After import, the domain display name initially uses the technical domain ID.

Export first performs deterministic checks. Blocking `mustFix` issues prevent export; non-blocking `confirm` issues require explicit confirmation.

## AI Assist (Optional)

AI Assist is disabled by default. Domain management, editing, saving, and YAML import/export remain available without an AI provider.

NEXONTO uses an OpenAI-compatible Chat Completions endpoint. The endpoint must be a complete URL; the model ID and supported response/thinking options depend on the selected provider.

### OpenAI-compatible provider example

Set environment variables in the same PowerShell terminal used to start the server:

```powershell
$env:AI_ENABLED = "true"
$env:AI_ENDPOINT = "<full OpenAI-compatible chat-completions URL>"
$env:AI_MODEL = "<provider model ID>"
$env:AI_API_KEY = "<provider API key>"
$env:AI_RESPONSE_FORMAT = "json-object"
$env:AI_THINKING_MODE = "disabled"
$env:AI_MAX_OUTPUT_TOKENS = "4096"
$env:AI_TIMEOUT_MS = "180000"

npm run dev:server
```

For Tencent Cloud TokenHub, use the current Chat Completions endpoint and model ID shown in your account or in the [official TokenHub language model documentation](https://cloud.tencent.com/document/product/1823/130079). Provider endpoints and model IDs can change, so they are intentionally not hard-coded here.

Do not commit real API keys. PowerShell environment variables apply only to the current process and its children; restart the server after changing the configuration.

Check the runtime status:

```powershell
Invoke-RestMethod "http://127.0.0.1:3000/api/ai/status"
```

For the example above, verify that:

- `enabled` is `true`
- `configured` is `true`
- `providerModel` matches the configured model
- `limits.requestTimeoutMs` is `180000`

Real provider requests can incur cost. Automated tests use a stub provider and do not contact TokenHub or another external model service.

### AI data and application boundaries

- The user must confirm the domain display name and description before generation.
- One non-empty plain-text `.txt` file can be attached as temporary reference context.
- TXT content, raw provider responses, and unapplied proposals are not stored in SQLite.
- A proposal is displayed only after strict Schema validation. One structural repair request may be attempted when a provider returns invalid output.
- Applying selected items is one atomic `proposal.apply` edit in the local working copy.
- Apply remains undoable and does not persist the model. The user must still select **Save**.
- Context-version checks, request cancellation, per-session rate limits, single-flight generation, and global concurrency limits protect the generation flow.
- `json-schema` requires provider support for strict structured output. Use `json-object` when the provider supports JSON mode but not strict JSON Schema response format.

## Configuration

### Server environment variables

All variables are optional.

| Variable | Default | Description |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Server bind address |
| `PORT` | `3000` | Server port |
| `DATA_DIR` | `<repository>/data` | SQLite data directory |
| `WEB_DIST` | `<repository>/apps/web/dist` | Built web asset directory |
| `BACKUP_LIMIT` | `5` | Retained historical documents per domain |
| `LOG_LEVEL` | `info` | Fastify log level |

PowerShell example:

```powershell
$env:PORT = "3100"
$env:DATA_DIR = "C:\nexonto-data"
$env:LOG_LEVEL = "info"
npm start
```

The server binds only to localhost by default. Bind to all interfaces only on a trusted network:

```powershell
$env:HOST = "0.0.0.0"
npm start
```

The current version has no account or authorization system. Do not expose it directly to an untrusted public network.

### AI environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `AI_ENABLED` | `false` | AI is enabled only when the value is exactly `true` |
| `AI_ENDPOINT` | empty | Complete OpenAI-compatible Chat Completions URL |
| `AI_MODEL` | empty | Provider model ID |
| `AI_API_KEY` | empty | Provider API key |
| `AI_RESPONSE_FORMAT` | `json-schema` | `json-schema` or `json-object` |
| `AI_THINKING_MODE` | `default` | `default`, `disabled`, or `enabled`; non-default values send the provider `thinking` parameter |
| `AI_TIMEOUT_MS` | `60000` | Total server deadline for one proposal request, in milliseconds |
| `AI_MAX_OUTPUT_TOKENS` | `4096` | Output-token limit for generation and the optional repair request |
| `AI_MAX_TXT_BYTES` | `1048576` | Maximum temporary TXT context size |
| `AI_MAX_OUTPUT_BYTES` | `2097152` | Maximum provider response size |
| `AI_MAX_ENTITIES` | `50` | Maximum proposed entities per request |
| `AI_MAX_ATTRIBUTES_PER_ENTITY` | `30` | Maximum attributes per proposed entity |
| `AI_MAX_RELATIONS` | `100` | Maximum proposed relations per request |
| `AI_MAX_CONSTRAINTS` | `100` | Maximum proposed constraints per request |
| `AI_MAX_REQUESTS_PER_MINUTE` | `10` | Maximum generation requests per session per minute |
| `AI_MAX_CONCURRENT_REQUESTS` | `4` | Maximum concurrent generation requests across the server |

In addition to `AI_ENABLED=true`, `AI_ENDPOINT`, `AI_MODEL`, and `AI_API_KEY` must all be non-empty before `/api/ai/status` reports `configured: true`.

The TXT and proposal-structure variables can tighten the request limits. Raising them above the API contract limits—1 MiB TXT, 50 entities, 30 attributes per entity, 100 relations, and 100 constraints—does not expand those hard contract limits.

## Data Storage and Backup

The default database path is:

```text
data/nexonto.db
```

SQLite can also create:

```text
data/nexonto.db-wal
data/nexonto.db-shm
```

Ontology documents, domain summaries, canvas layouts, revisions, and limited backups are stored in server-side SQLite. Browser storage contains only non-business preferences such as language and list view. AI TXT context and proposals are not persisted.

For a simple backup, stop the application and copy the entire `data` directory:

```powershell
New-Item -ItemType Directory -Force -Path .\backup | Out-Null
Copy-Item -Recurse -Force .\data .\backup\data
```

Stop the application before restoring and replace the `data` directory with the backup. Do not copy only `nexonto.db` while writes are active because committed data can still be present in the WAL file.

## Validation and Tests

Run these checks before submitting or releasing changes:

```powershell
npm run typecheck
npm test
npm run build
```

Run end-to-end tests with:

```powershell
npm run test:e2e
```

The E2E configuration builds the application and starts an isolated server at `127.0.0.1:3100` with a temporary database and stub AI provider. It does not require an API key or contact a real model. The Playwright project uses the locally installed Microsoft Edge browser.

## Commands

| Command | Purpose |
| --- | --- |
| `npm ci` | Install dependencies reproducibly from the lockfile |
| `npm run dev:web` | Start the Vite development server on port 5173 |
| `npm run dev:server` | Start the Fastify development server on port 3000 by default |
| `npm run typecheck` | Type-check all workspaces that provide a typecheck script |
| `npm test` | Run the Vitest test suite once |
| `npm run test:e2e` | Run Playwright E2E tests with Microsoft Edge |
| `npm run build` | Build production web and server assets |
| `npm start` | Start the already-built production server |
| `npm audit` | Ask npm to check installed dependencies against security advisories |

## Project Structure

```text
apps/
  web/                 React + Vite web application
  server/              Fastify + SQLite server
packages/
  domain/              Shared domain model, commands, checks, and YAML mapping
  contracts/           API request and response contracts
e2e/                    Playwright end-to-end tests
design/                 Requirements, designs, tasks, and prototype references
data/                   Default SQLite data directory
```

## Troubleshooting

### `/api/*` returns `502 Bad Gateway`

Vite is running but cannot reach Fastify. Start the server in another terminal:

```powershell
npm run dev:server
```

Then open <http://127.0.0.1:3000/api/health>. Both development processes must remain running.

### The web application cannot connect after changing the development API port

Vite's development proxy is fixed to `127.0.0.1:3000`. If you change the development server's `PORT`, also update the proxy target in `apps/web/vite.config.ts`.

### AI is disabled or not configured

Set all AI variables in the same terminal that starts `npm run dev:server`, restart the server, and inspect:

```powershell
Invoke-RestMethod "http://127.0.0.1:3000/api/ai/status"
```

### AI generation times out

For a slower reasoning provider, try:

```powershell
$env:AI_THINKING_MODE = "disabled"
$env:AI_MAX_OUTPUT_TOKENS = "4096"
$env:AI_TIMEOUT_MS = "180000"
```

Restart the server after changing the values. The web client reads the server timeout and allows an additional five seconds instead of using a fixed 65-second deadline.

### The production page does not open

Make sure the build exists before starting the server:

```powershell
npm run build
npm start
```

Confirm that `apps/web/dist/index.html` was generated.

### `better-sqlite3` cannot load

Use Node.js 24 or later and reinstall dependencies on the current machine:

```powershell
node --version
npm ci
```

Do not copy `node_modules` from another operating system or a different Node.js major version.

## Current Scope

NEXONTO currently provides domain management, strict YAML import/export, entity/attribute/relation/four-constraint modeling, Undo/Redo, automatic layout, explicit Save, revision conflict handling, bilingual UI, and optional AI Assist.

It does not currently provide accounts or authorization, real-time collaboration, automatic saving, mobile-first modeling, or shared SQLite access across multiple service instances. AI proposals always require human review and application and never save the model directly.

## License

NEXONTO is licensed under the [Apache License 2.0](LICENSE).
