# design-md

A Claude Code plugin for [DESIGN.md](https://stitch.withgoogle.com/docs/design-md/overview/) files — plain-text design system documents (YAML design tokens + markdown rationale) that AI agents read to generate consistent UI. The design counterpart to AGENTS.md.

## What it does

- **Extract** a design system from an existing codebase (Tailwind configs, CSS custom properties, theme files, component conventions) into a DESIGN.md
- **Author** a DESIGN.md from a brief ("playful coffee-shop app, warm, rounded")
- **Validate** with the official [`@google/design.md`](https://www.npmjs.com/package/@google/design.md) CLI — the skill writes files that lint clean by construction
- **Preview** any DESIGN.md as a self-contained HTML style guide: colour swatches, type ramp, spacing/radius scales, and components rendered from their resolved tokens with WCAG contrast badges
- **Diff & export** design systems (Tailwind v3/v4, W3C DTCG, CSS variables)

## Install

```
/plugin marketplace add timoconnellaus/design-md
/plugin install design-md@design-md
```

## Use

Ask Claude things like:

- "Extract a DESIGN.md from this codebase"
- "Create a design system for a calm healthcare scheduling app"
- "Lint my DESIGN.md and fix the warnings"
- "Show me a preview of the design system"

The bundled renderer also works standalone:

```
node skills/design-md/scripts/render.mjs DESIGN.md -o design-preview.html
```

## Notes

The skill's [spec reference](skills/design-md/references/spec.md) documents the DESIGN.md format as actually shipped in `@google/design.md` v0.4.0, including behaviour that differs from the published docs (11 lint rules, any-CSS-colour support, lossy exports, and CLI gotchas).

DESIGN.md is a format by Google's Stitch team. This plugin is unaffiliated; it uses the official CLI for validation.
