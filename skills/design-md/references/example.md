---
version: alpha
name: DevFocus Dark
description: A focused, minimal dark interface for a developer productivity tool.
colors:
  primary: "#4d7fff"
  on-primary: "#0b1326"
  secondary: "#475569"
  surface: "#0b1326"
  surface-raised: "#121c33"
  on-surface: "#dae2fd"
  error: "#ffb4ab"
typography:
  headline-lg:
    fontFamily: Inter
    fontSize: 32px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: -0.02em
  body-md:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  label-sm:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1
    letterSpacing: 0.08em
rounded:
  sm: 4px
  md: 8px
  full: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 32px
  xl: 64px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.md}"
    padding: 12px
  button-secondary:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.md}"
    padding: 12px
  input:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.sm}"
    padding: 10px
  chip-error:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.error}"
    rounded: "{rounded.full}"
    padding: 6px
  card:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.md}"
    padding: 16px
  divider:
    backgroundColor: "{colors.secondary}"
    height: 1px
---

# DevFocus Dark

## Overview

A focused, minimal dark interface for a developer productivity tool.
Clean lines, low visual noise, high information density. The UI should
feel like a well-configured terminal: calm, precise, never decorative.

## Colors

- **Primary** (#4d7fff): CTAs, active states, links, focus rings.
- **Secondary** (#475569): Borders, dividers, disabled states.
- **Surface** (#0b1326): Page background.
- **Surface-raised** (#121c33): Cards, inputs, raised panels.
- **On-surface** (#dae2fd): Primary text.
- **Error** (#ffb4ab): Validation errors, destructive actions.

## Typography

- **Headlines**: Inter semi-bold, tight letter spacing.
- **Body**: Inter regular at 16px for long-form readability.
- **Labels**: JetBrains Mono, uppercase, for technical metadata and buttons.

## Layout

Strict 8px spacing scale with 4px for fine adjustments. Content column
max 720px; full-bleed only for data tables.

## Elevation & Depth

No shadows. Depth comes from tonal layering: surface-raised panels on the
surface background, 1px secondary borders where separation needs emphasis.

## Shapes

Small radii (4px inputs, 8px buttons and cards). Pills (9999px) reserved
for status chips.

## Components

- **Buttons**: Primary uses brand blue fill with dark text; secondary is a
  raised tonal panel. Both 8px radius, 12px padding.
- **Inputs**: Raised tonal background, 4px radius, no border until focus.
- **Cards**: Raised tonal background, 8px radius, no shadow.
- **Chips**: Pill-shaped, used for statuses; error chip uses error text on surface.

## Do's and Don'ts

- Do use primary color for at most one action per view.
- Do keep text at 4.5:1 contrast or better on every background.
- Don't introduce new grays; use secondary for every border and divider.
- Don't mix radii within a single component group.
