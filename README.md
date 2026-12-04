# HAVEN

Personal AI coding workbench — agent chat + codebase viewer + any model + one-click
GitHub push, usable by Michael in the browser **and** by external agents over MCP.

Read `CLAUDE.md` (ground rules), `BLUEPRINT.md` (architecture), `DESIGN.md` (visual
system), `ROADMAP.md` (milestones). The approved visual reference lives in
`docs/prototypes/` — open the two HTML files in a browser.

## Setup (Windows 11 / PowerShell — the first-class platform)

```powershell
# prerequisites: Node 20+, pnpm 9+ (corepack enable)
pnpm install
copy .env.example .env        # then fill in OPENROUTER_API_KEY at minimum
pnpm dev                      # server on :3001, web on :5173
```

Open http://localhost:5173 — add a project by its local path, browse it, and talk
to the agent. Without `OPENROUTER_API_KEY` the whole UI still runs; the agent
politely tells you the key is missing.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | run server + web concurrently |
| `pnpm test` | vitest across workspaces (tests live next to source) |
| `pnpm typecheck` | `tsc --noEmit` across workspaces |
| `pnpm build` | production builds |
| `pnpm db:generate` / `pnpm db:migrate` | drizzle-kit schema → SQL migrations |
| `pnpm remote` / `pnpm remote off` | share Haven to your own devices over Tailscale HTTPS ([guide](docs/REMOTE-ACCESS.md)) |

## Layout

```
haven/
├── apps/
│   ├── web/        # Vite + React + Monaco — the HAVEN UI (see DESIGN.md)
│   └── server/     # Fastify + WebSockets + SQLite/Drizzle + native agent loop
├── packages/
│   └── shared/     # types + Zod schemas — the AgentSession/AgentEvent contract
├── docs/prototypes # approved HTML prototypes (visual source of truth)
└── BLUEPRINT.md · DESIGN.md · ROADMAP.md · FUTURE.md · CLAUDE.md
```

## Status (see ROADMAP.md for the full checklists)

- **M0 skeleton** — ✅ monorepo, health check, WS echo, SQLite + Drizzle, tests
- **M1 auth** — ✅ Better Auth: email one-time code works out of the box (dev code prints
  to the `pnpm dev` terminal); Google/GitHub buttons activate when you add OAuth
  credentials to `.env`; every API + WS route requires a session
- **M2 workspace viewer** — ✅ project by path (folder-picker UI), file tree, Monaco read-only viewing
- **M3 native agent loop** — ✅ OpenRouter + tools (read/write/edit/list/grep/glob/run_command),
  streaming tool calls over one WS channel per session, abort
- **M5 model selection** — ✅ ModelProfile CRUD (⚙ Manage models…), per-session picker,
  providers: OpenRouter / Ollama (local) / OpenAI / Anthropic / custom OpenAI-compatible
- **M4 voice** — ✅ dictation: mic button / hold Ctrl+Shift+Space → OpenAI (or Groq) speech-to-text,
  biased toward names in your code. Needs `OPENAI_API_KEY` (or `GROQ_API_KEY`) in `.env`.
  Works on localhost; on your phone via Tailscale HTTPS: `pnpm remote` ([guide](docs/REMOTE-ACCESS.md))
- **M4 attachments, M6+** — file/image drop, git panel, harness adapters, MCP server, hardening

Security prototype notes: every file tool resolves inside the active project root
(`..`, absolute and symlink escapes rejected — tested); secrets only via `.env`;
one active agent session per project (v1 collision rule).
