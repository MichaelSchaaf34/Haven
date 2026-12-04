# FUTURE — the parking lot

Ideas land here instead of expanding the current milestone. Promote to ROADMAP.md
only after M9 ships (or by deliberate decision, updating BLUEPRINT.md at the same time).

- Spoken replies / full two-way voice conversation mode (TTS)
- Local/offline dictation via whisper.cpp (or a faster-whisper server): already pluggable —
  point TRANSCRIBE_BASE_URL at any OpenAI-compatible STT server
- **Native iPhone app (App Store).** Plan: Tauri 2 iOS target wrapping the same web UI. Notes
  for when we get there: the recorder uses plain getUserMedia/MediaRecorder, which WKWebView
  supports (iOS 14.5+) once Info.plist has NSMicrophoneUsageDescription; the app's own origin
  counts as secure, so the HTTPS rule only applies to the *server* it talks to. The server
  can't run on the phone (it runs commands on your machine), so the app needs a reachable,
  HTTPS Haven server: Tailscale to your PC first, hosted later. Review risk to check early:
  App Store guideline 4.2 (apps that are "just a website") — the native mic, haptics, share
  sheet and offline shell help here.
- Global system-wide push-to-talk hotkey (unlocked by the Tauri wrap)
- Git worktrees so parallel agents can work the same repo without collisions (T3 Code-style)
- Multi-agent swarms: one lead agent dispatching sub-tasks (BridgeSwarm-style)
- Code indexing / RAG for very large repos (beyond agentic grep)
- PR review UI: open PRs, inline comments, request agent fixes
- Usage & cost dashboard per model/session
- Remote mode hardening: host the server, connect from anywhere (Tailscale *access* shipped via
  `pnpm remote`; still parked: hosted server, production build served by Fastify, per-device auth)
- Mobile-friendly PWA layout — *layout itself shipped (bottom-nav phone mode, pinch zoom,
  preview panel); still parked: installable PWA manifest + offline shell*
- **Touch-first dockable workspace (Michael's big one — promote after M6/M9).** Every panel
  (file tree, editor, agent, preview, terminals, git) becomes a movable tile: drag a panel by
  its header to dock it left/right/top/bottom, stack panels as tabs, tear one out to float,
  pinch any panel to scale it, save named layouts ("review", "phone testing", "agent-heavy")
  per device. Plan: adopt a docking library (`dockview` or `flexlayout-react`) instead of
  hand-rolling; layout = serializable JSON stored in the `Setting` table; reuse the
  fr-weight seam logic already proven in TerminalsView. Groundwork already in place:
  pointer-event drags, `touch-action` rules, per-panel `usePinchZoom`, PreviewPanel.
- Session sharing / export
- Prompt templates and reusable skills per project
