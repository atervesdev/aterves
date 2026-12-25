# Aterves — UI Design System

## Aesthetic Direction
**Tokyo Indie Zine × Quiet Speakeasy × Monospace Craft**

Inspired by Japanese indie culture (Amazarashi, vocalo-P, indie zines, understated street-punk typography), 1920s tailored restraint (classic quiet bars, hotel concierge precision, barista/patisserie craft), and the tactile ritual of paper, ash, and striking a match.

### Anti-Patterns (Strictly Avoid)
- No SaaS rounded cards (`rounded-xl`), soft drop shadows, or bubbly pill buttons
- No heavy bold marketing headings
- No neon cyberpunk glow or corporate blue gradients

---

## Color System
Supports **Light (default)**, **Dark**, and **System** modes, plus three selectable restrained accents.
Tokens are defined in `src/styles/index.css` and mapped into Tailwind v4 via `@theme inline` (e.g., `bg-canvas`, `bg-surface`, `bg-elevated`, `bg-glass`, `hover:bg-hover`, `text-ink-primary`, `text-ink-muted`, `border-rule`, `border-rule-strong`, `bg-accent`, `text-accent-ink`).

### Surfaces & Ink
| CSS Token | Tailwind Token | Light ("Alabaster & Cool Ash") | Dark ("Obsidian Smoke & Quiet Bar") |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `canvas` | `#fafafa` | `#0b0b0c` |
| `--bg-surface` | `surface` | `#f4f4f3` | `#101012` |
| `--bg-elevated` | `elevated` | `#ffffff` | `#161618` |
| `--bg-glass` | `glass` | `rgba(255, 255, 255, 0.86)` | `rgba(20, 20, 22, 0.86)` |
| `--bg-hover` | `hover` | `rgba(15, 15, 16, 0.04)` | `rgba(255, 255, 255, 0.04)` |
| `--bg-active` | `active` | `rgba(15, 15, 16, 0.07)` | `rgba(255, 255, 255, 0.075)` |
| `--ink-primary` | `ink-primary` | `#111112` | `#f2f2f3` |
| `--ink-secondary` | `ink-secondary` | `#525256` | `#a1a1a8` |
| `--ink-muted` | `ink-muted` | `#8a8a90` | `#66666d` |
| `--ink-faint` | `ink-faint` | `#b8b8be` | `#3f3f45` |
| `--rule` | `rule` | `rgba(15, 15, 16, 0.07)` | `rgba(255, 255, 255, 0.07)` |
| `--rule-strong` | `rule-strong` | `rgba(15, 15, 16, 0.14)` | `rgba(255, 255, 255, 0.14)` |

### Accent Presets (Single Restrained Accent)
| Preset | Light | Dark | Character |
| :--- | :--- | :--- | :--- |
| **Ember** *(default)* | `#d93829` | `#ef4b3c` | Surgical ember / matchstick / vermilion |
| **Brass** | `#9c7844` | `#caa46c` | Aged brass / champagne / bar trim |
| **Monochrome** | `#111112` | `#f2f2f3` | Pure sumi ink & ash only |

---

## Typography
- **UI Sans (EN + JA):** `Inter`, `Noto Sans JP`, `Yu Gothic UI`, system-ui, sans-serif
  - Default weights: `300` (Light) and `400` (Regular); `500` only for subtle emphasis
- **Technical Monospace:** `JetBrains Mono`, `Cascadia Mono`, `Consolas`, monospace (`.font-mono-tech` adds `tabular-nums`)
  - Used for file sizes, extensions, paths, timestamps, `ffprobe` specs, CLI previews, index codes (`01`, `//`), and status telemetry

## Geometry & Motion
- **Border radius:** `2px` for controls/inputs/buttons, `3px` for modal/popover shells
- **Elevation:** Flat surfaces separated by `1px` hairline rules (`border-rule` / `border-rule-strong`); translucent `bg-glass backdrop-blur-xl` for modals
- **Window Header:** Razor-thin custom frameless titlebar (`32px`)
- **Transitions:** `80–120ms` crisp ease-out; zero spring/bounce animations

## Core UI Primitives (`src/core/ui/`)
Shared primitives live in `src/core/ui/` and are exported from `src/core/ui/index.ts`:
- `Modal` — Backdrop overlay, Escape-key capture, glass shell, header with icon/title/subtitle/close button; sizes: `sm`, `md`, `lg`, `xl`, `2xl`
- `Button` — Variants: `primary` (ink fill), `accent` (accent fill), `outline`, `ghost`, `icon`, `danger`; sizes: `sm`, `md`
- `Input`, `Textarea` — Standardized hairline-bordered controls with `mono` and `size` options
- `Dropdown` — Portal-rendered select menu with `toolbar` and `field` variants, option `hint`s, icons, and keyboard navigation
- `Checkbox`, `Slider` — Standardized form toggle and range controls
- `SectionLabel` — Uppercase micro-label (`tracking-[0.16em]`), with optional bilingual `//` sub-label
- `SegmentedButton` — Compact toggle chips/pills for mode/preset selection (`ink` or `accent` active styles)
- `Kbd`, `Badge` — Monospace keycaps and compact inline tags

## Localization (i18n)
- First-class **English (`en`)** and **Japanese (`ja`)** support
- Optional **Bilingual Zine Sub-labels** toggle (e.g., `WORKSPACES // ワークスペース`)
