# BLUEPRINT — "Haven" (working title): AI coding workbench for you *and* your agents

## Requirements summary
A single app that replaces Cursor + Claude Code — usable by Michael directly and by AI
agents as programmatic clients. Core actions:

1. Open and browse any local repo (file tree + code viewer, Cursor-style)
2. Chat with an agent that reads/edits files and runs commands, using any chosen model
3. Switch models freely — open source, Chinese (DeepSeek/Qwen/Kimi/GLM), closed up to
   Claude Fable 5 and the GPT-5.6 Sol/Terra/Luna family
4. Review diffs of what the agent changed
5. Commit + push to GitHub in one click
6. External agents connect over MCP to open sessions, dispatch tasks, read diffs, push

**Users:** Michael (auth-ready for more later). **Target:** web app served by a local Node
server, Tauri desktop wrap as phase 2. **Greenfield. Prototype scope — shortcuts OK,
dead ends not.**

## Tech stack
- **Monorepo:** pnpm workspaces
- **Frontend:** Vite + React, Monaco Editor for code viewing/diffing
- **Backend:** Fastify + Node
- **Streaming:** WebSockets (agent session stream)
- **Auth:** Better Auth (self-hosted) — Google OAuth, GitHub OAuth (OAuth 2.0 + PKCE),
  email one-time code (passwordless). Server-side sessions in httpOnly cookies, stored in
  our own SQLite. Every table carries a `userId` from day one so going public later is a
  config change, not a rewrite.
- **Persistence:** SQLite + Drizzle ORM
- **Data model:** User, Project, Session, Message, ModelProfile, Setting
- **Model routing:** OpenRouter as primary router — one key covers essentially the whole
  open/Chinese/closed model zoo (Fable, GPT-5.6 family, DeepSeek, Qwen, Kimi, GLM);
  direct provider keys still pluggable; Ollama covers local models
- **VCS:** simple-git (status/diff/commit) + Octokit (repos, clone, PRs)
- **Agent architecture:** Hybrid — own agent loop (the learning-goldmine path, calling
  models directly via OpenRouter with tool use: read/write/edit, grep/glob/list,
  run_command via PowerShell) **plus** harness adapters behind a unified `AgentSession`
  interface:
  - **Claude Code** — adapter #1
  - **Codex** — first-party for GPT-5.6, OpenAI's native Windows sandbox by default
  - **Pi** — Armin Ronacher / Mario Zechner's minimal MIT-licensed harness, designed for
    direct in-process embedding (no subprocess)
  - Vercel AI SDK v7's `HarnessAgent` API gives one programmatic interface across
    Claude Code, Codex, and Pi
- **Agent access (external):** token-authenticated built-in MCP server exposing
  project/session/git tools, so any MCP-capable agent can open sessions, dispatch tasks,
  read diffs, and push — same pattern as BridgeMCP

## Decisions log
| Decision | Alternative considered | Why |
|---|---|---|
| OpenRouter as primary router | per-provider SDKs | one key ≈ every open/Chinese/closed model; direct keys still pluggable |
| Harness trio = Claude Code + Codex + Pi | OpenCode | OpenCode lost Claude subscription login after an Anthropic dispute; Codex is first-party for GPT-5.6 with native Windows sandbox; Pi embeds in-process (no subprocess), MIT-licensed |
| Better Auth (self-hosted) | Clerk / Auth0 | identical login UX, but sessions in our own DB, free, no hosted dependency for an app that also runs locally |
| Windows-first development | macOS/Linux-first | Michael builds and tests on Windows; all chosen harnesses run natively there |
| WebSockets for streaming | SSE | bidirectional (abort, input mid-run), one channel per session |
| Web app first, Tauri later | desktop-first | usable from anywhere immediately; wrap unlocks global hotkeys later |
| Plain CSS design tokens | Tailwind | the approved prototypes are raw CSS on custom properties; porting them 1:1 keeps the visual reference exact |
| Native loop calls OpenRouter directly (fetch + SSE) | Vercel AI SDK | the own loop is the learning path — raw streaming and tool-call delta assembly is the lesson; harness adapters (M7) can use richer SDKs |
| Dev-user auth stub until M1 | building Better Auth first | M3 is the heart; every table already carries userId so swapping in Better Auth is additive |

## Milestones (each ends runnable + demoable)
- **M0 Skeleton (on Windows)** — monorepo, Fastify hello, React renders, WS echo; built
  and run on Windows 11/PowerShell from commit one. *Demo: `pnpm dev`, page says hi.*
- **M1 Auth** — Better Auth wired in: Google + GitHub + email OTP login screen, protected
  routes, session cookie. *Demo: signed out → walled off; sign in → you're in.*
- **M2 Workspace viewer** — add project by path, file tree, Monaco read-only viewing.
  *Demo: browse any repo.*
- **M3 Own agent loop** ⭐ — one hardcoded model via OpenRouter, all tools, streaming chat
  with visible tool calls, abort. *Demo: "add a README badge" → file changed.*
  **This is the heart of the project — reach it fast, don't gold-plate M2 first.**
- **M4 Voice & file import** — push-to-talk dictation into the prompt box (Whisper-class
  STT, Web Speech fallback); drag-drop attachments flowing into model context.
  *Demo: speak a task, drop in a screenshot, agent acts on both.*
- **M5 Model selection** — ModelProfile CRUD UI, per-session model picker (GPT-5.6
  Sol/Terra/Luna, Fable, DeepSeek, Qwen, local Ollama). *Demo: same task on DeepSeek
  then Fable.*
- **M6 Git/GitHub** — status + diff panel, stage/commit (AI-drafted message button), push,
  branch switch. *Demo: one-click push visible on github.com.*
- **M7 Harness adapters** — Claude Code first, then Codex and Pi (via AI SDK
  `HarnessAgent` where it fits). *Demo: engine dropdown swaps brains.*
- **M8 Agent access (MCP)** — token-authenticated MCP server exposing project/session/git
  tools; concurrent sessions. *Demo: an external agent connects to Haven and dispatches
  a task that lands as a push.*
- **M9 Hardening-lite** — error sweep, session restore, secrets check, README. Then:
  Tauri desktop wrap as phase 2 (which also unlocks a *global* push-to-talk hotkey
  outside the browser).

## UI notes (see DESIGN.md + prototypes)
Two primary views prototyped and approved:
1. **Editor view** — resizable 3-panel layout (file tree / Monaco / agent chat), model
   selector + one-click Push in the top bar, harness toggle, tool calls rendered inline
   with diffs, status bar with branch/agent-state/token cost.
2. **Terminals view** — BridgeMind-style multi-session grid: drag a terminal's header to
   rearrange, drag the seams between terminals to resize (fractional tracks — neighbors
   auto-adjust), layout presets, maximize, spawn new sessions.
Layout state (panel sizes, grid weights, editor font size) persists to the Setting table.

## Testing strategy
Tests live next to code from M0 (vitest). Smoke checklist per core action: server + UI
start on Windows · sign in via Google/GitHub/OTP, verify signed-out users are walled off ·
open a repo and view a file · agent completes a file-editing task with visible tool calls ·
model swap mid-project works · one-click push lands on github.com · harness swap works ·
external MCP agent dispatches a task end-to-end.

## Known risks
- Windows child-process/path quirks (mitigated by Windows-first dev; test `run_command` in M0)
- Mic capture requires localhost or HTTPS (fine now; remember when hosting)
- Harness pricing/ToS for embedded use — **verify Claude Code's ToS around third-party
  embedding before M7** (e.g., Claude subscription usage through third-party tools)
- Parallel agents editing the same repo collide — v1 rule: one active session per project;
  git worktrees later (T3 Code-style)
- Big-repo context limits (agentic search now; RAG later)
- Going public later requires a real pre-launch security review, hosting plan, and backups
