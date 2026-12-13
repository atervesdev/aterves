# Atelier — UI Design System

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

### Surfaces & Ink
| Token | Light ("Zine Paper & Ash") | Dark ("Quiet Bar & Smoke") |
| :--- | :--- | :--- |
| `--bg-canvas` | `#F3F1EC` | `#111110` |
| `--bg-surface` | `#EAE7E0` | `#171716` |
| `--bg-elevated` | `#F8F7F3` | `#1E1E1C` |
| `--bg-hover` | `#E3DFD7` | `#222220` |
| `--ink-primary` | `#171716` | `#E8E5DE` |
| `--ink-secondary` | `#57544E` | `#A5A198` |
| `--ink-muted` | `#848078` | `#6E6B64` |
| `--rule` | `#D4D0C7` | `#292825` |
| `--rule-strong` | `#B8B3A8` | `#3D3B36` |

### Accent Presets (Single Restrained Accent)
| Preset | Light | Dark | Character |
| :--- | :--- | :--- | :--- |
| **Ember** *(default)* | `#B83728` | `#D64B3A` | Matchstick / lit ember / Japanese vermilion |
| **Brass** | `#8F6D3F` | `#B8935E` | Aged brass / whiskey amber / bar trim |
| **Monochrome** | `#171716` | `#E8E5DE` | Pure sumi ink & ash only |

---

## Typography
- **UI Sans (EN + JA):** `IBM Plex Sans`, `IBM Plex Sans JP`, `Noto Sans JP`, system-ui
  - Default weights: `300` (Light) and `400` (Regular); `500` only for tiny micro-labels
- **Technical Monospace:** `IBM Plex Mono`, `JetBrains Mono`, monospace
  - Used for file sizes, extensions, paths, timestamps, `ffprobe` specs, index codes (`01`, `//`), and status telemetry

## Geometry & Motion
- **Border radius:** `0px`–`2px` (sharp cut paper / rigid pack)
- **Elevation:** Flat surfaces separated by `1px` hairline rules (`--rule`)
- **Window Header:** Razor-thin custom frameless titlebar (`30px`)
- **Transitions:** `80–120ms` crisp ease-out; zero spring/bounce animations

## Localization (i18n)
- First-class **English (`en`)** and **Japanese (`ja`)** support
- Optional **Bilingual Zine Sub-labels** toggle (e.g., `WORKSPACES // ワークスペース`)
