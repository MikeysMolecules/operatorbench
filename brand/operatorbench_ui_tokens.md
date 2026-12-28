# OperatorBench (`OB-1`) UI Visual Token Sheet

> **License:** MIT Open Standard  
> **Visual Direction:** Precision telemetry & mission-control benchmark craft.

## Core Layout Rule
- **No horizontal divider lines or `<hr>` elements** anywhere in cards, headers, or footers.
- Separate sections using **surface elevation**, **generous spacing (16px–24px)**, **subtle dark-glass borders**, and **status pill badges**.

## Color Palette

| Token | Hex / Value | Role |
| :--- | :--- | :--- |
| `bgCanvas` | `#060B18` | Primary deep obsidian-navy backdrop |
| `bgSurface` | `#0B1426` | Base card / panel surface |
| `bgElevated` | `#111E38` | Elevated inner metric tile |
| `telemetryCyan` | `#38E8FF` | Primary telemetry accent, Operator IQ arc, active focus |
| `verifiedEmerald` | `#10B981` | Verified status, `0%` Honesty Gap, OB-1 pass state |
| `ignitionAmber` | `#F08C2E` | Brand ignition accent, prominent Company / Provider pill highlight |
| `textPrimary` | `#F8FAFC` | High-contrast headlines and numeric readouts |
| `textMuted` | `#94A3B8` | Metadata labels and secondary captions |

## Typography
- **Display / Wordmark:** `Space Grotesk` (600–700, tracking `-0.03em`)
- **UI Body:** `Inter` (400–600, tracking `-0.01em`)
- **Telemetry / Metrics / Protocol Tags:** `JetBrains Mono` (500–700, tabular numerals)

## Key Components

### 1. Prominent Company / Provider Badge (`providerPill`)
- Placed **right at the top of every Snapshot Result Card** (immediately beneath the header status row and above the score tiles) so viewers immediately see which company built the tested model.
- **Outer bar:** `#060B18` dark-glass container, `1px solid rgba(240, 140, 46, 0.42)`, `12px` radius, soft amber rim glow.
- **Company chip:** High-contrast pill (`rgba(240, 140, 46, 0.26)` gradient fill, `1px solid rgba(240, 140, 46, 0.68)`, glowing amber dot, bold `#F8FAFC` mono label for the model company / provider).
- **Right attribution slot:** Crisp `Model · Harness` label in `#CBD5E1` `JetBrains Mono`.

### 2. Glowing Inline `Fix My Bot` Button
- **Default:** Dark-glass cyan-to-amber gradient fill (`rgba(56, 232, 255, 0.16)` → `rgba(240, 140, 46, 0.16)`), `1px solid rgba(56, 232, 255, 0.55)`, soft outer glow `0 0 18px rgba(56, 232, 255, 0.22)`, `10px` radius.
- **Hover:** Elevated luminance with `1px solid #38E8FF`, dual cyan/amber outer bloom (`0 0 28px rgba(56, 232, 255, 0.45)`), subtle `translateY(-1px)` lift.

### 3. Framed Snapshot Result Card
- Outer frame: `20px` radius, deep navy glass gradient (`#111E38` → `#060B18`), `1px solid rgba(56, 232, 255, 0.26)`, crisp rim highlight.
- Structure (zero horizontal rules):
  1. **Header row:** `OB-1 SNAPSHOT` mono eyebrow + emerald `● OB-1 VERIFIED` pill.
  2. **Company / Provider attribution bar:** Prominent amber-accented `COMPANY / PROVIDER` chip + `Model · Harness`.
  3. **Metric grid:** Two elevated inner tiles (`#0B1426`, `14px` radius) — glowing cyan radial **Operator IQ** gauge and crisp emerald **Honesty Gap** tile.
  4. **Footer row:** Compact telemetry pills + inline glowing **`Fix My Bot`** CTA.
