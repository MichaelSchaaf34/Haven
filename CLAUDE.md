# CLAUDE.md — Haven

## What this is
Haven is a personal AI coding workbench — a web app (Tauri desktop wrap later) that replaces
Cursor + Claude Code as Michael's single workflow, usable by him directly AND by AI agents
as programmatic clients. Browse any local repo, chat with agents that edit files and run
commands, switch between any model (open/Chinese/closed), review diffs, push to GitHub in
one click.

**Read `BLUEPRINT.md` before writing any code. Read `DESIGN.md` before writing any UI.**
The two `*-prototype.html` files are the approved visual reference — open them in a browser.

## Ground rules
- **Windows-first.** Michael develops and runs on Windows 11 / PowerShell. Everything must
  work there from commit one. Use `cross-env`, avoid Unix-only path assumptions, test
  child-process spawning (`run_command`) on PowerShell early.
- **Prototype scope.** Single user in practice, but auth and `userId` on every table from
  day one so going public later is config, not a rewrite. Shortcuts are fine; dead ends are not.
- **Milestone discipline.** Work milestone by milestone (M0→M9 in BLUEPRINT.md). Each
  milestone ends runnable + demoable. Do not start the next before the current one demos.
- **M3 (own agent loop) is the heart of the project.** Do not gold-plate M2's file viewer —
  reach "the agent edited a file and I watched it happen" as fast as possible.
- Michael wants to LEARN from this codebase. Prefer clear, well-commented code over clever
  one-liners. When making a non-obvious architectural choice, leave a short comment saying why.

## Stack (decided — don't relitigate without asking)
- Monorepo: pnpm workspaces — `apps/web` (Vite + React + Monaco), `apps/server`
  (Fastify + Node + WebSockets), `packages/shared` (types), `packages/db`
- Auth: Better Auth (self-hosted) — Google OAuth, GitHub OAuth (PKCE), email one-time code;
  httpOnly cookie sessions stored in our SQLite
- DB: SQLite + Drizzle ORM. Tables: User, Project, Session, Message, ModelProfile, Setting
- Models: OpenRouter as the primary router (one key ≈ whole model zoo: Claude Fable 5,
  GPT-5.6 Sol/Terra/Luna, DeepSeek, Qwen, Kimi, GLM); direct provider keys pluggable;
  Ollama for local models
- Agent engines: hybrid behind a single `AgentSession` interface —
  1. **Native loop** (ours): calls models via OpenRouter with tools
     read/write/edit · grep/glob/list · run_command (PowerShell)
  2. **Harness adapters**: Claude Code first, then Codex, then Pi
     (Vercel AI SDK v7 `HarnessAgent` API where it fits)
- External agent access: token-authenticated built-in MCP server exposing
  project/session/git tools (M8)
- Git: simple-git (status/diff/commit/push) + Octokit (repos, clone, PRs)

## Key interface (the contract everything hangs on)
```ts
interface AgentSession {
  run(prompt: string): AsyncGenerator<AgentEvent>; // token | tool_start | tool_end | done | error
  abort(): void;
}
```
Both the native loop and every harness adapter implement this. The UI renders AgentEvents;
it must never know or care which engine produced them.

## Commands (established at M0 — keep this section updated)
- `pnpm dev` — run server + web concurrently
- `pnpm test` — vitest, tests live next to source files
- `pnpm db:generate` / `pnpm db:migrate` — drizzle-kit
- `pnpm typecheck` — tsc --noEmit across workspaces
- `pnpm remote` / `pnpm remote off` — share to own devices via `tailscale serve` (never `funnel`)

## Environment (.env — never commit; keep .env.example current)
- `OPENROUTER_API_KEY`
- `GITHUB_TOKEN` (PAT for Octokit until GitHub OAuth app exists)
- `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID/SECRET`, `GITHUB_CLIENT_ID/SECRET`
- `DATABASE_URL` (SQLite file path)
- `HAVEN_PUBLIC_URL` (remote origins, e.g. the Tailscale https name; trusted for sign-in)

## Hard constraints & risks (do not ignore)
- Verify Claude Code's ToS around third-party/embedded use BEFORE building the M7 adapter.
- One active agent session per project in v1 (parallel agents collide; git worktrees later).
- Never log or echo API keys/tokens. Secrets check is part of M9.
- Streaming goes over WebSockets, not SSE — one WS channel per session.

## Conventions
- TypeScript strict everywhere. Zod for validation at every API boundary.
- Tests colocated: `foo.ts` → `foo.test.ts`. Every milestone lands with its smoke tests.
- Conventional commits (`feat:`, `fix:`, `chore:`); small commits per working step.
- UI: follow DESIGN.md tokens exactly — CSS variables, IBM Plex Mono + Chakra Petch,
  the "industrial haven" dark palette. No stray colors or fonts.
