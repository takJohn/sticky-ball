# Sticky Ball — 3D Desk Sweeper

A fast-paced, Katamari-inspired 3D browser game set on a sunlit miniature desktop. Roll around, pick up escalating office supplies, and grow from **5 cm** to **40 cm** in **60 seconds**.

### Play Now
**[https://takjohn.github.io/sticky-ball/](https://takjohn.github.io/sticky-ball/)**

---

## How to Play

- Start at **5 cm** and roll into desk items that are **smaller than one-third of your current diameter** to stick them to your ball.
- As your ball grows, larger office supplies become absorbable—highlighted by pulsing pickup rings.
- Reach **40 cm** before the 60-second timer runs out to clear the stage, then keep rolling in **Overtime** to chase higher ranks:

| Rank | Target Size | Title |
| :--- | :--- | :--- |
| **B** | 40 cm | Stage Cleared |
| **A** | 47 cm | Master Sweeper |
| **S** | 56 cm | Desktop Legend |

## Controls

| Input | Action |
| :--- | :--- |
| `W` `A` `S` `D` | Roll the ball |
| `Mouse` or `Arrow Keys` | Rotate camera |
| `Space` or `Click` | Charge & release Spin-Dash |
| `Enter` | Start game |
| `F` | Toggle live FPS / draw-call performance overlay |

## Highlights

- **Procedural 3D Diorama:** All desktop furniture, office supplies, sunlit sky dome, and satin-varnish wood textures are generated procedurally in Three.js.
- **Instanced Rendering:** Pulsing pickup rings and grounded contact AO shadows render in single instanced draw calls for smooth 60 FPS gameplay.
- **Synthesized Audio:** Web Audio API sound effects for pickups, dashes, and milestones with a one-click mute toggle.

## Run Locally

**Prerequisites:** Node.js

```bash
npm install
npm run dev
```

Build the static production bundle:

```bash
npm run build
```

## Tech Stack

- **React 19** + **TypeScript**
- **Three.js** (WebGL)
- **Tailwind CSS**
- **Vite** + **GitHub Pages** (auto-deployed via GitHub Actions on push to `main`)
