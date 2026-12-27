# Wild Trails

Real-time **roaming isometric creature-catching game** — wander the wild, track
animals, and catch them. TypeScript + Three.js + Vite. Deployed to Vercel as a
static site. Part of OleyArcade.

A persistent **Field Journal** (the creature dex) is kept in `localStorage`.
There is **no backend, no accounts, and no network calls** — this is a static,
client-side game; the ONLY persistence is `localStorage`.

## Architecture
- `src/game/` — pure TypeScript, ZERO three.js imports, Node-testable
- `src/input/` — the impure DOM/touch input adapter (writes the pure intent)
- `src/rendering/` — three.js layer, reads game state, never mutates it
- `src/state/` — `localStorage` persistence (the Field Journal)
- `src/audio/` — Web Audio API, synthesized only, no audio files
- `src/utils/` — constants (all tuning) + pure math helpers

Loop: `input -> game.update() -> render -> repeat`, on a fixed SIM_DT timestep
with render interpolation (deterministic sim, smooth at any refresh rate).

The iso camera, dead-zone follow, and the input→world rotation are ported from
the OleyArcade fleet (rogue-descent) — match them, don't reinvent.

## Hard rules
- NEVER import `three` anywhere under `src/game/` — it stays Node-testable.
  DOM/touch input lives in `src/input/`, NOT `src/game/`.
- The rendering layer READS game state and NEVER mutates it.
- ALL tuning constants in `utils/constants.ts` — no magic numbers anywhere else.
- No external art assets — geometry is procedural (zero-assets).
- No external audio files — sound is synthesized via the Web Audio API.
- Bounded object pools; NO per-frame allocation in the loop.
- Mobile required: touch controls at PARITY with keyboard. This is a roaming
  game — it needs an on-screen joystick on mobile, feeding the same intent
  through the same iso rotation as the keys.
- `?debug=1` funnel telemetry on any multi-step pipeline.
  Instrument counts at each step: `spawn -> roam -> encounter ->
  catch-attempt -> resolve`.
- Diagnose before patching; tests pin BEHAVIOR, not "it ran".
- Node pinned to `24.x` (engines + `.nvmrc`).
- `npm run build` must pass before any PR.

## Testing
Vitest runs `src/**/*.test.ts`. A new test goes in an existing `__tests__` folder
under `src/audio`, `src/game`, `src/input`, `src/rendering` or `src/state`. No WebGL
tests needed — game logic is pure. The iso input-mapping regression (pressing
"up" must project straight up the screen under the 45° yaw) is pinned in
`player.test.ts` by projecting velocity through the real camera basis — keep it.

## Playing the game
`npm run play` plays the built game in a real browser, by touch and by keyboard, and
writes what it saw to `play-report/`: `report.json` and pictures. It walks up to animals,
tries to catch them, opens every panel and reloads. It takes about two and a half minutes.
Run it when a change touches how the game looks or plays, and look at the pictures.
`play.yml` runs the same on GitHub for every change to the game, and the fleet can start
it there at any time. It is not a required check, but
a Dependabot update waits for it. The scene is drawn in software there, so
its frame times say nothing about how smooth the game is.

## Deployment
Vercel auto-deploys on merge to main. Framework preset: Vite. No server routes,
no API endpoints — static client app. The live address is
https://wild-trails-game.vercel.app.

## PR workflow
Branch from latest main, PR, never commit to main directly. The **Remudero fleet**
builds the tasks in `plan/tasks.d/`, reviews every pull request and merges it when
the required checks pass: `Lint`, `Test`, `Build`, `E2E smoke (L2)` and
`remudero-review`. A pull request needs an `Acceptance:` block (claim and proof)
and a `Remudero-Task:` line, or that review cannot pass.

A PR is never a draft: the fleet marks a draft ready for review within a minute. For a
change to how the game looks or feels, run `npm run play` and look at the pictures
before you open the PR. `Play` runs again on the PR.
No PR waits for a playtest on a phone. These pictures can't show how smooth the game
is or how the joystick feels, so a PR that can change either says in its body that it
was not tried on a phone.

The Claude review only comments. The fleet cannot push `.github/workflows/` files,
so a person or a session opens those PRs. Dependabot's minor and patch updates
merge themselves once the checks pass. The fleet decides on a major one and on any
update of a package that ships in the game (`three`).

## Roadmap
See `plan/roadmap.md`.
