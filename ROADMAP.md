# ROADMAP — Haven

Work top to bottom. One milestone at a time. Check boxes as completed.
A milestone is DONE only when all boxes are checked, tests pass, and the demo works on Windows.

## M0 — Skeleton (on Windows)
- [x] pnpm workspace monorepo: `apps/web`, `apps/server`, `packages/shared`
- [x] Fastify server boots, `GET /api/health` returns 200
- [x] Vite + React renders a page (plain-CSS design tokens instead of Tailwind — see BLUEPRINT decisions log)
- [x] WebSocket echo works end to end
- [x] SQLite + Drizzle connected, first migration runs
- [x] Vitest configured in both apps; one passing test each
- [x] `.env.example` committed, `.env` gitignored, README with setup steps
- [x] `run_command` spike: server spawns PowerShell on win32 / sh elsewhere and captures output (verify on Michael's Windows 11 machine)
- **Demo:** `pnpm dev` → page loads, health check green, WS echo round-trips.

## M1 — Auth
- [x] Better Auth wired to Fastify + Drizzle/SQLite
- [x] Login screen: Continue with Google, Continue with GitHub, email one-time code
      (dev OTP prints to the pnpm dev terminal; social buttons activate once
      GOOGLE_/GITHUB_CLIENT_ID+SECRET are set in .env; SMTP delivery is a config drop-in)
- [x] Sessions via httpOnly + SameSite=Lax cookie; no tokens in localStorage (Secure flag arrives with TLS/hosting)
- [x] Auth middleware: every /api and WS route rejects unauthenticated requests
- [x] Rate limiting on auth endpoints; CSRF via Better Auth trusted-origin checks
- [x] Tests: protected route 401 when signed out, 200 when signed in (real email-OTP flow in tests)
- **Demo:** signed out → walled off; sign in with each method → you're in.

## M2 — Workspace viewer
- [x] Add/register a project by local path; projects list (scoped to userId)
- [x] File tree API + UI for any registered project
- [x] Monaco read-only file viewing with syntax highlighting
- [x] Path-escape guard: file APIs cannot read outside the project root (tested)
- **Demo:** register any repo on disk, browse it, open files.

## M3 — Own agent loop ⭐ (the heart)
- [x] `AgentSession` interface defined in packages/shared
- [x] OwnLoop engine: direct OpenRouter streaming client, one hardcoded default model (SDK swap deferred — see BLUEPRINT decisions log)
- [x] Tools: read_file, write_file, edit_file, list_dir, grep, glob, run_command
- [x] Loop: model → tool calls → execute → results → repeat until done/abort
- [x] WS streaming: text deltas + visible tool calls/results in the chat UI
- [x] Abort button actually cancels mid-run
- [x] Sessions + messages persisted; reload restores the conversation
- [x] Tests: tool dispatcher (valid call, unknown tool, bad args, path escape)
- **Demo:** "add a badge to the README" → watch tools fire → file changed on disk.

## M4 — Voice & file import
- [x] Push-to-talk: hold Ctrl+Shift+Space → MediaRecorder captures → release → text in prompt box
      (plus a tap-to-toggle mic button for touch, live level meter, Esc to discard)
- [x] Server `Transcriber` interface; OpenAI (gpt-4o-transcribe, accuracy first) + Groq
      Whisper large-v3 backup; vocabulary hint from the open file + project names
      *(Web Speech fallback dropped: its accuracy on code words is too poor to be worth it)*
- [x] Voice on phones over the network: Tailscale HTTPS via `pnpm remote`
      (docs/REMOTE-ACCESS.md) — verified in a simulated tailnet; confirm on a real iPhone
- [ ] Drag-drop / file-picker upload → Attachment table + storage
- [ ] Images flow into model context (multimodal); text files extracted into context
- [ ] Optional "copy file into repo" action
- **Demo:** speak a task, drop in a screenshot, agent acts on both.

## M5 — Model selection
- [x] ModelProfile CRUD (provider, baseUrl, key ref, model name) + settings UI
      (seeded catalog per user; every row editable; keys referenced by env-var NAME only)
- [x] Per-session model picker: GPT-5.6 Sol, Fable, DeepSeek, Qwen, Kimi, GLM, Haiku, etc.
- [x] Ollama local provider works (OpenAI-compatible endpoint; resolution tested — verify
      against a running Ollama on Michael's machine)
- [x] Token usage recorded per message
- **Demo:** run the same task on DeepSeek, then Fable; compare.

## M6 — Git & GitHub
- [ ] Git status + diff panel (Monaco diff view) per project
- [ ] Stage, commit, push, branch create/switch from the UI
- [ ] "Draft commit message" button (uses current model on the staged diff)
- [ ] Octokit: list repos, clone by URL; PAT stored via env/settings
- [ ] Tests: git service (dirty tree, nothing staged, push rejected)
- **Demo:** one click → commit lands on github.com.

## M7 — Harness adapters
- [ ] Verify each harness's ToS/pricing for embedded use before building
- [ ] Claude Code adapter (Agent SDK / stream-json) behind AgentSession
- [ ] Codex adapter; Pi adapter (in-process SDK) — via AI SDK HarnessAgent where it fits
- [ ] Engine dropdown in the session UI; same chat/tool-call rendering for all engines
- **Demo:** swap engines mid-project, same UX.

## M8 — Agent access (MCP)
- [ ] MCP server endpoint (Streamable HTTP) with per-user API token auth
- [ ] Tools: list_projects, create_session, run_task, get_status, get_diff, commit_and_push
- [ ] Concurrent sessions; enforce one active session per project (v1 collision rule)
- **Demo:** an external agent connects, dispatches a task, it lands as a push.

## M9 — Hardening-lite
- [ ] Error-handling sweep: kill the DB / drop the network — graceful failures everywhere
- [ ] Session restore, empty states, loading states
- [ ] Secrets audit: nothing in code or git history
- [ ] README complete: fresh clone → running app using only its instructions
- [ ] BLUEPRINT.md decisions log updated to match reality
- **Then:** Phase 2 — Tauri desktop wrap (+ global push-to-talk hotkey).
