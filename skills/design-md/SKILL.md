---
name: design-md
description: Generate, validate, and preview DESIGN.md files — plain-text design system documents (YAML design tokens + markdown rationale) that AI agents read to produce consistent UI. Use when the user wants to (1) extract a design system from an existing codebase, (2) author a DESIGN.md from a brief or vibe description, (3) lint or validate a DESIGN.md, (4) visualize or preview a design system as an HTML style guide, (5) diff two design system versions, or (6) export design tokens to Tailwind or W3C DTCG format. Triggers include mentions of DESIGN.md, design tokens files, design system docs, or "make the agents follow our design".
---

# DESIGN.md

DESIGN.md is to design what AGENTS.md is to code: a single file agents read so every screen they generate shares one visual identity. YAML front matter carries the normative tokens (colors, typography, spacing, rounded, components); the markdown body explains intent. Full format details, token types, section order, and all 8 lint rules: read [references/spec.md](references/spec.md) **before writing any DESIGN.md content**.

Validation uses the official Google CLI (`npx @google/design.md`) — never hand-roll validation. The visual preview uses the bundled renderer script. `$SKILL_DIR` below means this skill's base directory (announced when the skill loads).

## Workflow: extract from a codebase

Goal: capture the design language the code already has — real values, not invented ones. The codebase is the source of truth.

1. **Locate the token sources.** Look in order of authority:
   - Design token / theme files: `tailwind.config.*` (`theme` and `theme.extend`), CSS `@theme` blocks (Tailwind v4), `:root` custom properties, `theme.ts`/`tokens.ts`, styled-components/emotion themes, Chakra/MUI/Mantine theme objects, SCSS variables.
   - Font loading: Google Fonts links/imports, `@font-face`, `next/font` calls.
   - Component library config: shadcn `components.json`, DaisyUI themes, CSS framework config.
   - If none exist, harvest from the components themselves: repeated hex/oklch/hsl values, repeated radii, spacing rhythm, shadow patterns.
2. **Distill, don't dump.** Deduplicate near-identical colors; assign each surviving color a functional role (`primary`, `surface`, `on-surface`, …). A codebase with 40 hex values has a palette of maybe 8. Same for spacing: find the scale (4px? 8px?), not every literal.
3. **Read the product, not just the styles.** Skim the README and core screens to write an honest Overview section: what the product is, who it's for, what the UI should feel like. Pull do's and don'ts from observable conventions (e.g. "all interactive elements share the 8px radius", "shadows only on overlays").
4. **Write the file** following the authoring rules below, then validate and preview (workflows below).

Default output location: `DESIGN.md` at the project root, next to README.md. If the project already has one (root or `.stitch/DESIGN.md`), update it in place.

## Workflow: author from a brief

The user describes a vibe ("playful coffee-shop app, warm, rounded"). Translate intent into concrete tokens: pick a real palette (hex values with WCAG-safe text pairs), real fonts (name specific families), a spacing scale, radii, and component styles. Then write prose sections that explain *why*, so a future agent can extrapolate to cases the tokens don't cover. Ask the user only about genuinely open choices (e.g. light vs dark base) — propose defaults for everything else. Validate and preview when done.

## Authoring rules (lint-clean by construction)

Write files that pass the linter on the first run:

- Front matter first, `---` delimited, then body. Body sections in canonical order: Overview, Colors, Typography, Layout, Elevation & Depth, Shapes, Components, Do's and Don'ts. Omit freely; never duplicate a heading (hard error); custom sections go after canonical ones.
- Always define `colors.primary` and at least one typography token (`body-md` minimum).
- Components may only use: `backgroundColor`, `textColor`, `typography`, `rounded`, `padding`, `size`, `height`, `width`. Token references `"{colors.x}"` must resolve to defined tokens.
- If any component is defined, every color token should be referenced by at least one component — otherwise drop the color or the linter flags it as orphaned.
- Every `backgroundColor`/`textColor` pair ≥ 4.5:1 contrast (WCAG AA). Compute before writing, don't guess.
- Quote hex values and token references; keep prose color names mapped to token names.

## Workflow: validate

```bash
npx @google/design.md lint DESIGN.md --format json
```

Exit 1 means errors. Parse the JSON findings; fix errors always, fix warnings unless the user explicitly wants the flagged state; infos are informational. Re-run until clean. Report the final summary (`errors/warnings/infos`) to the user.

Caveat: malformed YAML front matter yields a *warning* and exit 0, not an error — a clean exit is not proof the file parsed. Confirm the token-summary info line reports the counts you expect.

## Workflow: preview

Render a self-contained HTML style guide — color swatches with contrast ratios, type ramp, spacing/radius scales, components drawn from their resolved tokens, and the prose body:

```bash
node "$SKILL_DIR/scripts/render.mjs" DESIGN.md -o design-preview.html
```

Run this after generating or materially editing a DESIGN.md, then offer to open it (`open design-preview.html` on macOS). The renderer is deterministic — do not hand-write preview HTML.

## Diff and export

```bash
npx @google/design.md diff OLD.md NEW.md --format json        # changed token names + regression flag; exit 1 on regression
npx @google/design.md export --format css-tailwind DESIGN.md  # Tailwind v4 @theme CSS
npx @google/design.md export --format tailwind DESIGN.md      # Tailwind v3 theme.extend JSON
npx @google/design.md export --format dtcg DESIGN.md          # W3C Design Tokens tokens.json
```

Use `diff` when the user revises an existing design system, and surface any regression it reports. All export formats drop `components` — exports feed a build; DESIGN.md remains the source of truth. More formats, flags, and CLI gotchas: see the CLI reference in [references/spec.md](references/spec.md).
