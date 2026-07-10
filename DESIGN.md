# DESIGN.md — Haven design system

Aesthetic: **"industrial haven."** Cooled-iron darks, ember-orange accents, squared-off
technical type, subtle film grain. Dense but calm — built to be stared at for hours.
The two HTML prototypes in this folder are the source of truth for look, feel, and
interaction; open them in a browser. (They carry the old HAVEN wordmark — swap to HAVEN.)

- `editor-prototype.html` — main editor view
- `terminals-prototype.html` — multi-session terminal grid

## Type
- **Code / body / terminal:** JetBrains Mono (300–600) — trialing; was IBM Plex Mono and the
  final font is still an open decision. Base 13px, editor zoomable 10–20px
  (A−/A+ control in status bar + Ctrl+scroll in editor).
- **Display (logo, buttons, panel labels, tabs):** Chakra Petch (400–700). Panel labels are
  10px uppercase, letter-spacing .18em.

## Color tokens (CSS variables — use these, never raw hex in components)
```css
--iron-950:#0c0b09; --iron-900:#121110; --iron-850:#171614; --iron-800:#1d1b18;
--iron-750:#24211d; --iron-700:#2c2823; --iron-600:#3d382f; --iron-400:#6b6354;
--iron-300:#8f8674; --iron-200:#b5ab96; --iron-100:#e3dbc8;
--ember:#ff6b1a;       /* primary accent: actions, active states, drag/drop indicators */
--ember-hot:#ffa04d;   /* hover/emphasis text on dark */
--ember-dim:#a3430f;   /* gradients, muted borders */
--ember-glow:rgba(255,107,26,.14);  /* glows/active backgrounds */
--steel-blue:#6ba4c8;  /* user/human attribution, native-loop tags */
--moss:#8fb85c;        /* success, additions, running status */
--warn:#e0b34c;        /* modified files, tool-call icons */
```
Syntax highlighting: keywords #e08a5a · functions #e8c87a · strings #a8c68a ·
types #7fb3d3 · comments --iron-400 italic.

Global: `--iron-950` app background; 3.5%-opacity SVG turbulence grain overlay,
fixed, pointer-events none.

## Layout
- **Top bar 52px:** logo (8-point spark, 2.6s pulse) · project switcher · spacer ·
  model selector · Push button.
- **Editor view:** CSS grid `sidebar 5px 1fr 5px agent-panel`. Sidebar default 240px
  (min 160 / max 480); agent panel default 380px (min 280 / max 640). 5px seam handles
  glow ember on hover; drag to resize, double-click to reset defaults.
- **Terminals view:** fractional-track grid. Column/row weights are `fr` arrays;
  dragging the 10px seam between terminals trades weight between adjacent tracks
  (min 0.25fr) so neighbors auto-adjust — space is always conserved. Corner handle
  resizes both axes. Double-click a seam to even everything out. Header drag reorders
  panes (ghost follows cursor; drop edge — left/right/top/bottom — lights up ember).
  Layout presets: 1 / 2 / 3 columns.
- **Status bar 28px:** branch (ember-hot) · modified/added counts · agent state with
  pulsing pip · right side: zoom control, ws status, token count + running cost, Ln/Col.
- Sharp corners everywhere — **no border-radius**. Depth via 1px borders + glows,
  not elevation shadows (except menus/ghosts).

## Component notes
- **Model selector:** grouped dropdown — Frontier / Open-Chinese / Fast-Cheap. Each row:
  name, meta (ctx, traits), tag chip (`best` ember, `oss` moss, `closed` neutral).
  Active row: ember-glow bg + 2px ember left border.
- **Push button:** ember gradient, uppercase Chakra Petch, dirty-file count chip.
  States: idle → pushing (animated dots) → pushed (moss, ✓) → toast
  ("✓ Pushed to origin/main · n files · commit msg") → reset.
- **Harness toggle:** segmented control in agent panel header — Native / Claude Code /
  Codex / Pi. Active segment ember-glow.
- **Tool calls:** collapsible bordered blocks inside agent messages — warn-colored ⚒ icon,
  tool name, target file, status (`✓ done` moss); body shows diff (+moss / −red #c96a5a).
- **Terminal pane:** header (⣿⣿ grip, session name, engine tag — `claude` ember /
  `native` steel-blue — status pip, maximize ⛶, close ✕) · scrollback · input row with
  ember `›` caret. Line classes: hdr ember-hot · prompt steel-blue · tool warn ·
  ok moss · dim iron-400.
- **Attribution rule:** human = steel-blue, agent = ember, everywhere.

## Interaction principles
- Every drag affordance announces itself with an ember glow on hover.
- Destructive/expensive actions get one satisfying click, not ceremony (Push is the model).
- Streaming cursor: 7px ember block, 1s blink, subtle glow.
- Entry/exit micro-animations 200–600ms ease-out; nothing bouncy.

## Implementation mapping (React)
- Panel resizing → `react-resizable-panels`; terminal grid weights = persisted layout state.
- Header-drag reorder → `dnd-kit`.
- Persist panel sizes, grid weights, font size, layout preset to the `Setting` table.
- Tailwind: register the tokens above as theme colors; fonts via Google Fonts or self-host.
