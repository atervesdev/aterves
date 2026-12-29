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
Supports **4 concrete palettes** plus **System Sync** (`system` follows OS light/dark using the Vesper brand pair), **4 restrained accents**, **4 typography presets**, **3 font scales**, and a **software-rendered custom cursor**.

Tokens are defined in `src/styles/index.css` and mapped into Tailwind v4 via `@theme inline` (e.g., `bg-canvas`, `bg-surface`, `bg-elevated`, `bg-glass`, `hover:bg-hover`, `text-ink-primary`, `text-ink-muted`, `border-rule`, `border-rule-strong`, `bg-accent`, `text-accent-ink`). Palette definitions live in `src/core/theme.ts`.

### Palettes (`data-palette`)
| Palette ID | Label | Polarity | Canvas | Surface | Ink Primary | Default Accent |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`vesper-basalt`** *(default)* | Vesper Basalt (`宵・玄武`) | Dark | `#161412` | `#1e1b18` | `#f4efe6` | `celadon` (`#a8c5ad`) |
| `vesper-pearl` | Vesper Pearl (`宵・真珠`) | Light | `#f5f1ea` | `#ece6dc` | `#26211c` | `celadon` (`#52785b`) |
| `obsidian-smoke` | Classic Noir (`定番・黒`) | Dark | `#0b0b0c` | `#101012` | `#f2f2f3` | `ember` (`#ef4b3c`) |
| `alabaster-paper` | Classic Blanc (`定番・白`) | Light | `#fafafa` | `#f4f4f3` | `#111112` | `ember` (`#d93829`) |
| `system` | System Sync (`自動・宵`) | Auto | Follows OS (`vesper-pearl` / `vesper-basalt`) | — | — | `celadon` |

### Accent Presets (`data-accent`)
| Preset | Light | Dark | Character |
| :--- | :--- | :--- | :--- |
| **Celadon** *(default)* | `#52785b` | `#a8c5ad` | Pale celadon green (`薄緑・青磁`) |
| **Ember** | `#d93829` | `#ef4b3c` | Surgical ember / matchstick / vermilion (`熾火・朱`) |
| **Amber** | `#a8620c` | `#e5a93c` | Warm honey amber (`温かな琥珀`) |
| **Monochrome** | `var(--ink-primary)` | `var(--ink-primary)` | Pure sumi ink & ash only (`墨・灰のみ`) |

### Syntax & Cursor Tokens
- Editorial syntax tokens: `--syn-keyword`, `--syn-string`, `--syn-func`, `--syn-number`, `--syn-type`, `--syn-comment` (adjusted per palette).
- Software-rendered custom cursor (`CursorMode`: `"aterves"` | `"aterves-large"` | `"system"`): `--cursor-fill`, `--cursor-stroke`, `--cursor-shadow`.
- Analog matte print / film grain overlay: `.aterves-grain` (subtle SVG noise texture).

---

## Typography Presets (`data-typography`)
Four pure typographic pairings selectable in **Settings → Appearance** and the TitleBar switcher. Switching typography changes fonts and display masthead styling only—button borders, radii, cards, and modals stay consistent across presets:

| Preset ID | Label | Display / UI Fonts | Character |
| :--- | :--- | :--- | :--- |
| **`tokyo-editorial`** *(default)* | Tokyo Editorial (`東京・編集`) | `Inter`, `Space Grotesk`, `Zen Kaku Gothic New` | Clean geometric editorial sans |
| `shibuya-street` | Shibuya Street (`渋谷・街角`) | `Syne`, `Dela Gothic One`, `Space Grotesk` | Bold poster display typography |
| `kyoto-mincho` | Kyoto Mincho (`京都・明朝`) | `Cormorant Garamond`, `Shippori Mincho` | Literary print monograph serif |
| `cyber-brutal` | Neo Blueprint (`電脳・構造`) | `DotGothic16`, `JetBrains Mono` | Pixel-gothic & technical monospace |

## Typography & Font Size Presets (`data-font-size`)
- **UI Sans (EN + JA):** `Inter`, `Zen Kaku Gothic New`, `Noto Sans JP`, system-ui, sans-serif (overridden per `data-typography`)
  - Default weights: `300` (Light) and `400` (Regular); `500` only for subtle emphasis
- **Technical Monospace:** `JetBrains Mono`, `Cascadia Mono`, `Consolas`, monospace (`.font-mono-tech` adds `tabular-nums`)
  - Used for file sizes, extensions, paths, timestamps, `ffprobe` specs, CLI previews, index codes (`01`, `//`), and status telemetry
- **Font Scale (`--font-scale`):** `small` (`1.0` / 100%), `normal` (`1.12` / 112%, default), `large` (`1.25` / 125%)

## Geometry, Motion & Theme Plugin Token Contract
- **Core UI Chrome Tokens:** Defined centrally in `src/styles/themes.css` (`--ui-radius: 2px`, `--ui-card-radius: 2px`, `--ui-border-style: solid`, `--ui-border-width: 1px`, `--ui-btn-border-*`, `--ui-card-border-*`, `--ui-modal-border-*`, `--ui-btn-shadow*`, `--ui-card-shadow`, `--ui-modal-shadow`).
- **Theme Plugin Overrides:** `src/core/theme.ts` exposes `ThemeTokenName`, `ThemeTokenOverrides`, `ThemePluginPayload`, and `applyThemePlugin()` so future user theme plugins can override any color, syntax, typography, or UI chrome token (plus optional custom CSS) cleanly via `<style id="aterves-theme-plugin">` without modifying core styles.
- **Elevation:** Flat surfaces separated by `1px` hairline rules (`border-rule` / `border-rule-strong`); translucent `bg-glass backdrop-blur-xl` for modals
- **Window Header:** Razor-thin custom frameless titlebar (`32px`)
- **Transitions:** `80–120ms` crisp ease-out; zero spring/bounce animations

## Core UI Primitives (`src/core/ui/`)
Shared primitives live in `src/core/ui/` and are exported from `src/core/ui/index.ts`:
- `cn` — Class name merge helper
- `Modal` — Backdrop overlay, Escape-key capture, glass shell, header with icon/title/subtitle/close button; sizes: `sm`, `md`, `lg`, `xl`, `2xl`
- `Button` — Variants: `primary`, `accent`, `outline`, `ghost`, `icon`, `danger`; sizes: `sm`, `md`
- `Input`, `Textarea` — Standardized hairline-bordered controls with `mono` and `size` options
- `Dropdown` — Portal-rendered select menu with `toolbar` and `field` variants, option `hint`s, icons, and keyboard navigation
- `Checkbox`, `Slider` — Standardized form toggle and range controls
- `SectionLabel` — Uppercase micro-label (`tracking-[0.16em]`), with optional bilingual `//` sub-label
- `SegmentedButton` — Compact toggle chips/pills for mode/preset selection (`ink` or `accent` active styles)
- `Kbd`, `Badge` — Monospace keycaps and compact inline tags

## Localization (i18n)
- First-class **English (`en`)** and **Japanese (`ja`)** support
- Optional **Bilingual Zine Sub-labels** toggle (e.g., `WORKSPACES // ワークスペース`)
