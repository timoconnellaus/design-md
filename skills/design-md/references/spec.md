# DESIGN.md format specification (condensed)

Source: `npx @google/design.md spec --rules` (v0.4.0, spec version `alpha`) — verified against the shipped CLI, which is broader than the published docs pages in places noted below.

A DESIGN.md has two layers:

1. **YAML front matter** — machine-readable design tokens. Normative: these exact values win.
2. **Markdown body** — human-readable rationale in `##` sections. Context for *how* to apply the tokens. Prose may use descriptive color names ("Midnight Forest Green") as long as they correspond to token names.

The spec is a foundation, not a prescription: unknown sections and custom token names are accepted, not rejected. Extend freely for domain-specific needs.

## Front matter schema

Delimited by lines containing exactly `---`. Must be the first thing in the file.

```yaml
---
version: alpha            # optional
name: Daylight Prestige   # display name for the design system
description: ...          # optional
omitted: [...]            # optional: sections intentionally left out
colors:
  <token-name>: <Color>           # "#1A1C1E" — quoted hex, sRGB
typography:
  <token-name>: <Typography>      # composite object, properties below
rounded:
  <scale-level>: <Dimension>      # sm: 4px
spacing:
  <scale-level>: <Dimension | number>   # md: 16px, or unitless (column counts, ratios)
components:
  <component-name>:
    <property>: <string | token reference>
---
```

`<scale-level>` is any descriptive string key; common: `xs, sm, md, lg, xl, full`.

## Token types

| Type | Format | Example |
|---|---|---|
| Color | any valid CSS color, quoted | `"#1A1C1E"`, `"oklch(0.7 0.1 250)"`, `"red"` |
| Dimension | number + unit (`px`, `em`, `rem`) | `48px`, `-0.02em` |
| Token reference | `{path.to.token}`, quoted | `"{colors.primary}"` |
| Typography | composite object | below |

Colors accept hex (`#RGB`/`#RGBA`/`#RRGGBB`/`#RRGGBBAA`), named colors, `rgb()`/`hsl()`/`hwb()`, wide-gamut (`oklch()`/`oklab()`/`lch()`/`lab()`), and `color-mix()`. All are converted to sRGB internally for contrast checking. **Hex `#RRGGBB` is the recommended default** — best tooling support, and the bundled preview renderer computes contrast badges only for hex.

### Typography properties

| Property | Type | Notes |
|---|---|---|
| fontFamily | string | font family name |
| fontSize | Dimension | |
| fontWeight | number | 400, 700 — bare number or quoted string both fine |
| lineHeight | Dimension or number | unitless multiplier recommended (`1.6`) |
| letterSpacing | Dimension | |
| fontFeature | string | font-feature-settings |
| fontVariation | string | font-variation-settings |

### Token references

`{path.to.token}` resolves against the YAML tree. Outside `components`, references must point to a **primitive** value. Inside `components`, references to composites (e.g. `{typography.label-md}`) are permitted.

### Component properties (closed set)

Only these property names are recognized — anything else triggers the `broken-ref` lint error:

`backgroundColor` (Color), `textColor` (Color), `typography` (Typography), `rounded` (Dimension), `padding` (Dimension), `size` (Dimension), `height` (Dimension), `width` (Dimension).

**Variants** (hover, active, pressed) are separate component entries with a related key name; define only the properties that change:

```yaml
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: 12px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
```

## Body sections — canonical order

All sections use `##` headings. An optional `#` title heading is allowed but not parsed. Omit sections that aren't relevant, but those present must appear in this order (out-of-order → `section-order` warning; **duplicate section headings → hard error, file rejected**):

| # | Section | Aliases | Content |
|---|---|---|---|
| 1 | Overview | Brand & Style | Brand personality, audience, emotional response. Fallback context when no specific rule applies. |
| 2 | Colors | | Palette roles and usage. Prose mirrors `colors` tokens. |
| 3 | Typography | | Semantic roles (headline/body/label) and voice. Most systems: 9–15 levels. |
| 4 | Layout | Layout & Spacing | Grid model, spacing scale, containment. Mirrors `spacing`. |
| 5 | Elevation & Depth | Elevation | Shadows, or flat alternatives (borders, tonal layers). |
| 6 | Shapes | | Corner radii and shape language. Mirrors `rounded`. |
| 7 | Components | | Per-component style guidance. Mirrors `components`. |
| 8 | Do's and Don'ts | | Guardrails for generation. Concrete, imperative bullets. |

Custom sections (e.g. `## Iconography`, `## Motion`) may be added after the canonical ones; consumers preserve them.

## Recommended token names

Not required, but consistent with common systems:

- **colors**: `primary`, `secondary`, `tertiary`, `neutral`, `surface`, `on-surface`, `error`
- **typography**: `headline-display`, `headline-lg`, `headline-md`, `body-lg`, `body-md`, `body-sm`, `label-lg`, `label-md`, `label-sm`
- **rounded**: `none`, `sm`, `md`, `lg`, `xl`, `full`

## Consumer behavior for unknown content

| Scenario | Behavior |
|---|---|
| Unknown section heading | Preserve; no error |
| Unknown color token name | Accept if value is a valid Color |
| Unknown typography token name | Accept |
| Unknown spacing value | Accept; stored as string if not a valid Dimension |
| Unknown component property | Accept **with warning** |
| Duplicate section heading | **Error; file rejected** |

## The 11 lint rules (v0.4.0)

Run: `npx @google/design.md lint DESIGN.md --format json`. Exit 1 on errors, 2 on missing file.

| Rule | Severity | Trigger | Author to avoid it |
|---|---|---|---|
| broken-ref | **error** | A `{ref}` doesn't resolve (incl. circular); component property outside the closed set | Only reference tokens you defined; only use the 8 component properties |
| missing-primary | warning | `colors` present but none named `primary` | Always name the main color `primary` |
| contrast-ratio | warning | Component `backgroundColor`/`textColor` pair below WCAG AA 4.5:1 | Check pairs before writing; pick text colors with headroom |
| orphaned-tokens | warning | A color token never referenced by any component (fires only if ≥1 component defined) | Every color earns its place in at least one component, or drop it |
| missing-typography | warning | `colors` present but `typography` empty | Always define at least `body-md` |
| section-order | warning | Recognized sections out of canonical order | Follow the order table above |
| unknown-key | warning | Top-level YAML key looks like a typo of a schema key | Spell `colors`, `typography`, `rounded`, `spacing`, `components` exactly |
| token-like-ignored | warning | Top-level key looks like a token map but isn't in the schema — silently ignored by exporters | Put custom token groups under prose sections, not front matter top level |
| missing-sections | info | `spacing` or `rounded` absent while other tokens exist | Define both when you have opinions; accept the info otherwise |
| token-summary | info | Always emitted; token counts | Informational only |
| omitted-rules | info | Redundant/unknown entries in `omitted` | Only list real section names you actually left out |

**Caveat:** malformed YAML front matter does NOT fail the lint — it produces a warning and exit 0. A clean exit code is not proof the file parsed; check that `findings` has no YAML-parse warning and the token-summary counts look right.

## CLI reference (verified v0.4.0)

```bash
npx @google/design.md lint DESIGN.md --format json     # exit 1 on errors, 2 on missing file
npx @google/design.md diff OLD.md NEW.md --format json # changed token NAMES only (no values) + regression flag; exit 1 on regression
npx @google/design.md export --format tailwind DESIGN.md      # Tailwind v3 theme.extend JSON (alias: json-tailwind)
npx @google/design.md export --format css-tailwind DESIGN.md  # Tailwind v4 CSS @theme block
npx @google/design.md export --format css-vars --prefix ds DESIGN.md  # :root custom properties
npx @google/design.md export --format dtcg DESIGN.md          # W3C Design Tokens JSON
npx @google/design.md spec --rules                     # full live spec + rules table (~17KB)
```

Notes:
- **Every export format drops `components`** (and css-vars also drops typography; dtcg drops lineHeight units). Exports are lossy — DESIGN.md stays the source of truth.
- `--format text` is a no-op alias for json. `--format markdown` on `lint` gives a readable report (undocumented).
- stdin: `lint -` is broken in 0.4.0; use `design.md lint -- -`.

## Programmatic API

When the host project has `@google/design.md` installed, `import { lint } from '@google/design.md/linter'` returns `{ designSystem, findings, summary, tailwindConfig, sections, documentSections }`. `designSystem` is the only place the **fully-resolved** token set exists (components included, every `{ref}` substituted with typed values: `{type:'color', hex, r, g, b, luminance}` / `{type:'dimension', value, unit}`). Fields are `Map`s — convert before `JSON.stringify`. **Never import the package root** (`@google/design.md`): it is the CLI bin and will execute and `process.exit(1)`.
