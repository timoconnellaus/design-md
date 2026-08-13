#!/usr/bin/env node
/**
 * render.mjs — render a DESIGN.md (Google Stitch spec) into a self-contained
 * HTML style guide. Zero dependencies: node: builtins only. Node 18+.
 *
 * Usage: node render.mjs <path/to/DESIGN.md> [-o output.html]
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve as resolvePath } from 'node:path';
import { pathToFileURL } from 'node:url';

/* ------------------------------------------------------------------ *
 * YAML front matter
 * ------------------------------------------------------------------ */

// ponytail: shallow YAML subset parser — files are pre-validated by the
// official @google/design.md linter, which owns full-YAML edge cases
export function parseYaml(src) {
  const root = {};
  const stack = [{ indent: -1, obj: root }];
  for (const raw of String(src).split(/\r?\n/)) {
    if (!raw.trim() || /^\s*#/.test(raw)) continue;
    const indent = raw.length - raw.trimStart().length;
    const m = raw.trim().match(/^(?:"([^"]*)"|'([^']*)'|([^:]+?))\s*:\s*(.*)$/);
    if (!m) continue; // not a mapping line (lists, anchors, …) — out of subset
    const key = m[1] ?? m[2] ?? m[3];
    const rest = m[4];
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
    const parent = stack[stack.length - 1].obj;
    if (rest === '' || rest.startsWith('#')) {
      const child = {};
      parent[key] = child;
      stack.push({ indent, obj: child });
    } else {
      parent[key] = parseScalar(rest);
    }
  }
  return root;
}

function parseScalar(raw) {
  let s = raw.trim();
  const q = s[0];
  if (q === '"' || q === "'") {
    let out = '';
    for (let i = 1; i < s.length; i++) {
      if (s[i] === '\\' && q === '"' && i + 1 < s.length) { out += s[++i]; continue; }
      if (s[i] === q) break;
      out += s[i];
    }
    return out;
  }
  const c = s.search(/\s#/); // trailing comment after an unquoted scalar
  if (c >= 0) s = s.slice(0, c).trim();
  if (s.startsWith('#')) return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : '';
  if (s === '') return '';
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (s === 'true' || s === 'false') return s === 'true';
  if (s === 'null' || s === '~') return null;
  return s;
}

/** Split a DESIGN.md into { tokens, body }. Throws if front matter is absent. */
export function parseDesign(text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/);
  if (lines[0].trim() !== '---') throw new Error('no YAML front matter: file must start with a line containing exactly "---"');
  let end = -1;
  for (let i = 1; i < lines.length; i++) if (lines[i].trim() === '---') { end = i; break; }
  if (end === -1) throw new Error('unterminated YAML front matter: no closing "---" line');
  return {
    tokens: parseYaml(lines.slice(1, end).join('\n')),
    body: lines.slice(end + 1).join('\n').replace(/^\n+/, ''),
  };
}

/* ------------------------------------------------------------------ *
 * Token references
 * ------------------------------------------------------------------ */

const REF_RE = /^\s*\{([^{}]+)\}\s*$/;

function lookup(tree, path) {
  return path.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), tree);
}

/**
 * Resolve a value that may be a `{path.to.token}` reference.
 * Returns { value, unresolved } — `unresolved` holds the raw `{ref}` text when
 * the reference is dangling or cyclic (never throws).
 */
export function resolveValue(tree, value, seen = new Set()) {
  if (typeof value !== 'string') return { value, unresolved: null };
  const m = value.match(REF_RE);
  if (!m) return { value, unresolved: null };
  const path = m[1].trim();
  if (seen.has(path)) return { value, unresolved: value }; // cycle guard
  seen.add(path);
  const found = lookup(tree, path);
  if (found === undefined || found === null) return { value, unresolved: value };
  return resolveValue(tree, found, seen);
}

/** Resolve a component definition; composites (typography) resolve one level deep. */
export function resolveComponent(tree, def) {
  const out = {};
  for (const [k, v] of Object.entries(def || {})) {
    const r = resolveValue(tree, v);
    if (r.value && typeof r.value === 'object') {
      const obj = {};
      for (const [ck, cv] of Object.entries(r.value)) obj[ck] = resolveValue(tree, cv).value;
      out[k] = { value: obj, raw: v, unresolved: r.unresolved };
    } else {
      out[k] = { value: r.value, raw: v, unresolved: r.unresolved };
    }
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Color / contrast (WCAG 2.x)
 * ------------------------------------------------------------------ */

export function hexToRgb(hex) {
  const h = String(hex).trim().replace(/^#/, '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.length === 8 ? h.slice(0, 6) : h;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
}

export function relativeLuminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast ratio between two hex colors, or null if either is not a hex color. */
export function contrastRatio(a, b) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  if (!A || !B) return null;
  const l1 = relativeLuminance(A);
  const l2 = relativeLuminance(B);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function contrastGrade(ratio) {
  if (ratio >= 4.5) return { cls: 'b-ok', label: 'AA' };
  if (ratio >= 3) return { cls: 'b-warn', label: 'AA large' };
  return { cls: 'b-bad', label: 'fail' };
}

/** Pick #000 or #fff — whichever reads better on `bg`. */
function readableOn(bg) {
  const w = contrastRatio(bg, '#ffffff');
  const b = contrastRatio(bg, '#000000');
  if (w == null || b == null) return '#1c1917';
  return w >= b ? '#ffffff' : '#000000';
}

/* ------------------------------------------------------------------ *
 * Markdown (minimal, no raw-HTML passthrough)
 * ------------------------------------------------------------------ */

export function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function inlineMd(src) {
  const codes = [];
  let t = escapeHtml(src).replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, txt, href) =>
    /^\s*javascript:/i.test(href) ? txt : `<a href="${href}">${txt}</a>`);
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

export function renderMarkdown(md) {
  const lines = String(md).split(/\r?\n/);
  const out = [];
  let para = [], listType = null, items = [], quote = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${inlineMd(para.join(' '))}</p>`); para = []; } };
  const flushList = () => {
    if (listType) { out.push(`<${listType}>${items.map((t) => `<li>${inlineMd(t)}</li>`).join('')}</${listType}>`); listType = null; items = []; }
  };
  const flushQuote = () => { if (quote.length) { out.push(`<blockquote><p>${inlineMd(quote.join(' '))}</p></blockquote>`); quote = []; } };
  const flushAll = () => { flushPara(); flushList(); flushQuote(); };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], trimmed = line.trim();
    let m;
    if (/^\s*```/.test(line)) {
      flushAll();
      const buf = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) buf.push(lines[i]);
      out.push(`<pre><code>${escapeHtml(buf.join('\n'))}</code></pre>`);
    } else if (!trimmed) {
      flushAll();
    } else if ((m = trimmed.match(/^(#{1,4})\s+(.*)$/))) {
      flushAll();
      out.push(`<h${m[1].length}>${inlineMd(m[2].trim())}</h${m[1].length}>`);
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushAll();
      out.push('<hr>');
    } else if ((m = trimmed.match(/^>\s?(.*)$/))) {
      flushPara(); flushList();
      quote.push(m[1]);
    } else if ((m = trimmed.match(/^[-*+]\s+(.*)$/)) || (m = trimmed.match(/^\d+[.)]\s+(.*)$/))) {
      flushPara(); flushQuote();
      const type = /^[-*+]\s/.test(trimmed) ? 'ul' : 'ol';
      if (listType !== type) { flushList(); listType = type; }
      items.push(m[1]);
    } else if (listType && /^\s{1,}/.test(line)) {
      items[items.length - 1] += ' ' + trimmed; // lazy list-item continuation
    } else {
      flushList(); flushQuote();
      para.push(trimmed);
    }
  }
  flushAll();
  return out.join('\n');
}

/* ------------------------------------------------------------------ *
 * Value helpers
 * ------------------------------------------------------------------ */

function toPx(v) {
  if (typeof v === 'number') return v;
  const m = String(v).trim().match(/^(-?\d*\.?\d+)(px|rem|em|pt)?$/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  return m[2] === 'rem' || m[2] === 'em' ? n * 16 : m[2] === 'pt' ? n * (96 / 72) : n;
}

function toCssLength(v) {
  if (typeof v === 'number') return `${v}px`;
  return /^-?\d*\.?\d+$/.test(String(v).trim()) ? `${v}px` : String(v).trim();
}

/** Strip characters that could break out of an inline style attribute. */
function cssSafe(v) {
  return String(v).replace(/[<>{};\\]/g, '').replace(/"/g, "'").trim();
}

const MONO_HINT = /(mono|code|courier|consol|typewriter)/i;
const SERIF_HINT = /(serif|georgia|times|garamond|playfair|merriweather|lora|charter|cambria)/i;

function fontStack(family) {
  const name = cssSafe(family);
  if (!name) return 'system-ui, sans-serif';
  if (MONO_HINT.test(name)) return `'${name}', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  if (SERIF_HINT.test(name) && !/sans/i.test(name)) return `'${name}', Georgia, 'Times New Roman', serif`;
  return `'${name}', system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;
}

function typographyDecls(t, { sizeCap } = {}) {
  const d = [];
  if (t.fontFamily) d.push(`font-family:${fontStack(t.fontFamily)}`);
  if (t.fontSize != null) {
    const px = toPx(t.fontSize);
    d.push(`font-size:${sizeCap && px != null ? `${Math.min(px, sizeCap)}px` : cssSafe(toCssLength(t.fontSize))}`);
  }
  if (t.fontWeight != null) d.push(`font-weight:${cssSafe(t.fontWeight)}`);
  if (t.lineHeight != null) d.push(`line-height:${cssSafe(t.lineHeight)}`);
  if (t.letterSpacing != null) d.push(`letter-spacing:${cssSafe(t.letterSpacing)}`);
  if (t.fontFeature) d.push(`font-feature-settings:${cssSafe(t.fontFeature)}`);
  if (t.fontVariation) d.push(`font-variation-settings:${cssSafe(t.fontVariation)}`);
  return d;
}

function plural(n, one, many = one + 's') {
  return `${n} ${n === 1 ? one : many}`;
}

/* ------------------------------------------------------------------ *
 * Component grouping (base + `-suffix` variants)
 * ------------------------------------------------------------------ */

export function groupComponents(names) {
  const all = new Set(names);
  const parentOf = new Map();
  for (const name of names) {
    let best = null;
    for (const other of all) {
      if (other !== name && name.startsWith(other + '-') && (!best || other.length > best.length)) best = other;
    }
    parentOf.set(name, best);
  }
  const chain = (name) => {
    const path = [name];
    let cur = name, guard = 0;
    while (parentOf.get(cur) && guard++ < 16) { cur = parentOf.get(cur); path.unshift(cur); }
    return path; // [root, …, name]
  };
  const groups = [];
  const byRoot = new Map();
  for (const name of names) {
    if (!parentOf.get(name)) {
      const g = { base: name, chain: [name], variants: [] };
      groups.push(g);
      byRoot.set(name, g);
    }
  }
  for (const name of names) {
    const path = chain(name);
    if (path.length > 1) {
      byRoot.get(path[0]).variants.push({ name, suffix: name.slice(path[0].length + 1), chain: path });
    }
  }
  return groups;
}

/* ------------------------------------------------------------------ *
 * HTML sections
 * ------------------------------------------------------------------ */

const COMPONENT_PROPS = ['backgroundColor', 'textColor', 'typography', 'rounded', 'padding', 'size', 'height', 'width'];

function section(id, title, count, inner) {
  return `<section class="sec" id="${id}">
  <div class="sec-hd"><h2>${escapeHtml(title)}</h2>${count ? `<span class="n">${escapeHtml(count)}</span>` : ''}</div>
  ${inner}
</section>`;
}

function unresolvedBadge(raw) {
  return `<span class="badge b-unres" title="unresolved token reference">${escapeHtml(raw)}</span>`;
}

function colorsSection(colors) {
  const entries = Object.entries(colors).filter(([, v]) => typeof v !== 'object');
  if (!entries.length) return '';
  const cards = entries.map(([name, value]) => {
    const hex = hexToRgb(value) ? String(value).trim() : null;
    return `<div class="card sw">
      <div class="sw-block">${hex
        ? `<div class="sw-color" style="background:${cssSafe(hex)}"></div>`
        : `<div class="sw-color sw-bad">${unresolvedBadge(value)}</div>`}</div>
      <div class="sw-meta"><div class="sw-name">${escapeHtml(name)}</div><div class="sw-hex">${escapeHtml(String(value))}</div></div>
    </div>`;
  }).join('\n');
  return section('colors', 'Colors', plural(entries.length, 'token'), `<div class="grid-colors">${cards}</div>`);
}

const PANGRAM = 'The quick brown fox jumps over the lazy dog';

function typographySection(typography) {
  const entries = Object.entries(typography).filter(([, v]) => v && typeof v === 'object');
  if (!entries.length) return '';
  const rows = entries.map(([name, t]) => {
    const style = typographyDecls(t, { sizeCap: 40 }).join(';');
    const px = toPx(t.fontSize);
    const summary = [
      t.fontFamily && `fontFamily: ${t.fontFamily}`,
      t.fontSize != null && `fontSize: ${t.fontSize}`,
      t.fontWeight != null && `fontWeight: ${t.fontWeight}`,
      t.lineHeight != null && `lineHeight: ${t.lineHeight}`,
      t.letterSpacing != null && `letterSpacing: ${t.letterSpacing}`,
      t.fontFeature && `fontFeature: ${t.fontFeature}`,
      t.fontVariation && `fontVariation: ${t.fontVariation}`,
    ].filter(Boolean).map((s) => escapeHtml(s)).join('<span class="dot">·</span>');
    const capped = px != null && px > 40 ? '<span class="note">shown at 40px</span>' : '';
    return `<div class="type-row">
      <div class="type-name">${escapeHtml(name)}${capped}</div>
      <div class="type-sample" style="${style}">${PANGRAM}</div>
      <div class="type-props">${summary}</div>
    </div>`;
  }).join('\n');
  return section('typography', 'Typography', plural(entries.length, 'scale'), `<div class="card">${rows}</div>`);
}

function spacingSection(spacing) {
  const entries = Object.entries(spacing).filter(([, v]) => typeof v !== 'object');
  if (!entries.length) return '';
  const rows = entries.map(([name, value]) => {
    const px = toPx(value);
    const w = px == null ? 0 : Math.max(2, Math.min(Math.abs(px), 320));
    return `<div class="sp-row">
      <div class="sp-name">${escapeHtml(name)}</div>
      <div class="sp-track">${px == null ? unresolvedBadge(value) : `<div class="sp-bar" style="width:${w}px"></div>`}</div>
      <div class="sp-val">${escapeHtml(String(value))}</div>
    </div>`;
  }).join('\n');
  return section('spacing', 'Spacing', plural(entries.length, 'step'), `<div class="card pad-y">${rows}</div>`);
}

function roundedSection(rounded) {
  const entries = Object.entries(rounded).filter(([, v]) => typeof v !== 'object');
  if (!entries.length) return '';
  const boxes = entries.map(([name, value]) => {
    const px = toPx(value);
    const r = px == null ? 0 : Math.min(Math.abs(px), 36);
    return `<div class="rd">
      <div class="rd-box" style="border-radius:${r}px"></div>
      <div class="rd-name">${escapeHtml(name)}</div>
      <div class="rd-val">${escapeHtml(String(value))}</div>
    </div>`;
  }).join('\n');
  return section('rounded', 'Rounded', plural(entries.length, 'radius', 'radii'), `<div class="card rd-row">${boxes}</div>`);
}

function sampleMarkup(name, props, stageInk) {
  const decls = [];
  const bg = props.backgroundColor;
  const fg = props.textColor;
  if (bg && !bg.unresolved) decls.push(`background-color:${cssSafe(bg.value)}`);
  if (fg && !fg.unresolved) decls.push(`color:${cssSafe(fg.value)}`);
  if (props.rounded && !props.rounded.unresolved) decls.push(`border-radius:${cssSafe(toCssLength(props.rounded.value))}`);
  if (props.padding && !props.padding.unresolved) decls.push(`padding:${cssSafe(toCssLength(props.padding.value))}`);
  if (props.size && !props.size.unresolved) {
    const s = cssSafe(toCssLength(props.size.value));
    decls.push(`width:${s}`, `height:${s}`);
  }
  if (props.width && !props.width.unresolved) decls.push(`width:${cssSafe(toCssLength(props.width.value))}`);
  if (props.height && !props.height.unresolved) decls.push(`height:${cssSafe(toCssLength(props.height.value))}`);
  if (props.typography && !props.typography.unresolved && props.typography.value && typeof props.typography.value === 'object') {
    decls.push(...typographyDecls(props.typography.value));
  }
  // A hairline element (divider, rule) can't hold its own label — keep it empty.
  const explicitH = props.size?.value ?? props.height?.value;
  const tiny = explicitH != null && (toPx(explicitH) ?? 99) < 16;
  if (tiny || !decls.length) decls.push('width:100%');
  if (!decls.some((d) => d.startsWith('background-color'))) decls.push(`box-shadow:inset 0 0 0 1px ${stageInk === '#ffffff' ? 'rgba(255,255,255,.25)' : 'rgba(0,0,0,.18)'}`);
  return `<div class="sample" style="${decls.join(';')}">${tiny ? '' : escapeHtml(name)}</div>`;
}

function propList(props) {
  const rows = COMPONENT_PROPS.filter((k) => props[k]).map((k) => {
    const p = props[k];
    let shown;
    if (p.unresolved) shown = unresolvedBadge(p.unresolved);
    else if (p.value && typeof p.value === 'object') {
      shown = escapeHtml(Object.entries(p.value).map(([ck, cv]) => `${ck} ${cv}`).join(', '));
    } else shown = escapeHtml(String(toCssLength(p.value)));
    // provenance without braces, so a resolved ref never reads as an unresolved one
    const m = typeof p.raw === 'string' ? p.raw.match(REF_RE) : null;
    const ref = m && !p.unresolved ? `<i class="ref">via ${escapeHtml(m[1].trim())}</i>` : '';
    return `<div class="prop"><b>${k}</b><span>${shown}${ref}</span></div>`;
  });
  return rows.length ? `<div class="comp-props">${rows.join('')}</div>` : '';
}

function contrastBadge(props) {
  const bg = props.backgroundColor, fg = props.textColor;
  if (!bg || !fg || bg.unresolved || fg.unresolved) return '';
  const ratio = contrastRatio(bg.value, fg.value);
  if (ratio == null) return '';
  const g = contrastGrade(ratio);
  return `<span class="badge ${g.cls}" title="WCAG 2.x contrast of textColor on backgroundColor">${ratio.toFixed(2)}:1 ${g.label}</span>`;
}

function componentsSection(tree, components) {
  const names = Object.keys(components).filter((n) => components[n] && typeof components[n] === 'object');
  if (!names.length) return '';
  const resolved = new Map(names.map((n) => [n, resolveComponent(tree, components[n])]));
  const merged = (chain) => Object.assign({}, ...chain.map((n) => resolved.get(n) || {}));

  const surfaceRaw = tree.colors?.surface ?? tree.colors?.background ?? '#ffffff';
  const surface = hexToRgb(surfaceRaw) ? String(surfaceRaw).trim() : '#ffffff';
  const stageInk = tree.colors?.['on-surface'] && hexToRgb(tree.colors['on-surface'])
    ? String(tree.colors['on-surface']).trim()
    : readableOn(surface);

  const cards = groupComponents(names).map((g) => {
    const baseProps = resolved.get(g.base);
    const samples = [
      `<div class="stage-item">${sampleMarkup(g.base, baseProps, stageInk)}</div>`,
      ...g.variants.map((v) => `<div class="stage-item"><div class="variant-label">${escapeHtml(v.suffix)}</div>${sampleMarkup(v.name, merged(v.chain), stageInk)}</div>`),
    ].join('');
    const variantBlocks = g.variants.map((v) => `<div class="variant-block">
      <div class="variant-head"><span class="comp-name">${escapeHtml(v.name)}</span>${contrastBadge(merged(v.chain))}</div>
      ${propList(resolved.get(v.name))}
    </div>`).join('');
    return `<div class="card comp">
      <div class="comp-hd"><span class="comp-name">${escapeHtml(g.base)}</span>${contrastBadge(baseProps)}</div>
      <div class="stage" style="background:${cssSafe(surface)};color:${cssSafe(stageInk)}">${samples}</div>
      ${propList(baseProps)}
      ${variantBlocks}
    </div>`;
  }).join('\n');
  return section('components', 'Components', plural(names.length, 'component'), `<div class="grid-comps">${cards}</div>`);
}

/* ------------------------------------------------------------------ *
 * Page
 * ------------------------------------------------------------------ */

function fontLink(typography) {
  const families = [...new Set(Object.values(typography)
    .filter((t) => t && typeof t === 'object' && t.fontFamily)
    .map((t) => String(t.fontFamily).trim())
    .filter((f) => /^[\w][\w .'-]*$/.test(f)))];
  if (!families.length) return '';
  const q = families.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;500;600;700`).join('&');
  return `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${q}&display=swap">`;
}

const CSS = `
*,*::before,*::after{box-sizing:border-box}
:root{
  --bg:#f5f5f4;--card:#fff;--ink:#1c1917;--ink-2:#57534e;--ink-3:#8a827b;
  --line:#e7e5e4;--line-2:#d6d3d1;--accent:#4f46e5;
  --ok:#15803d;--ok-bg:#dcfce7;--warn:#a16207;--warn-bg:#fef3c7;--bad:#b91c1c;--bad-bg:#fee2e2;
  --mono:ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace;
  --sans:system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.55 var(--sans);overflow-x:hidden;
  -webkit-font-smoothing:antialiased}
img,svg{max-width:100%}
.wrap{max-width:1120px;margin:0 auto;padding:56px 24px 112px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;min-width:0}
.pad-y{padding:10px 0}

/* header */
.hd{border-bottom:1px solid var(--line-2);padding-bottom:28px}
.hd h1{margin:0 0 10px;font-size:clamp(30px,5vw,44px);line-height:1.05;letter-spacing:-.025em}
.hd .desc{margin:0 0 18px;max-width:62ch;font-size:17px;color:var(--ink-2)}
.hd .meta{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.chip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;
  background:var(--accent);color:#fff;font:600 11px/1.6 var(--mono);letter-spacing:.06em;text-transform:uppercase}
.census{font:12px/1.6 var(--mono);color:var(--ink-3)}

/* sections */
.sec{margin-top:44px}
.sec-hd{display:flex;align-items:baseline;gap:12px;margin-bottom:16px;padding-bottom:9px;border-bottom:1px solid var(--line-2)}
.sec-hd h2{margin:0;font-size:12px;letter-spacing:.13em;text-transform:uppercase;color:var(--ink)}
.sec-hd .n{font:11px/1 var(--mono);color:var(--ink-3)}

/* colors */
.grid-colors{display:grid;grid-template-columns:repeat(auto-fill,minmax(176px,1fr));gap:12px}
.sw{overflow:hidden}
.sw-block{padding:10px;
  background-image:linear-gradient(45deg,#eceae8 25%,transparent 25%),linear-gradient(-45deg,#eceae8 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#eceae8 75%),linear-gradient(-45deg,transparent 75%,#eceae8 75%);
  background-size:14px 14px;background-position:0 0,0 7px,7px -7px,-7px 0}
.sw-color{height:92px;border-radius:8px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.12)}
.sw-bad{display:flex;align-items:center;justify-content:center;background:#fff}
.sw-meta{padding:10px 12px 12px;border-top:1px solid var(--line)}
.sw-name{font-size:13px;font-weight:600;word-break:break-word}
.sw-hex{margin-top:2px;font:12px/1.5 var(--mono);color:var(--ink-2);text-transform:uppercase}

/* typography */
.type-row{padding:20px 22px;border-top:1px solid var(--line)}
.type-row:first-child{border-top:0}
.type-name{margin-bottom:12px;font:11px/1 var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--ink-3)}
.type-name .note{margin-left:10px;letter-spacing:.02em;text-transform:none;opacity:.8}
.type-sample{margin-bottom:12px;overflow-x:auto;overflow-y:hidden;color:var(--ink)}
.type-props{font:11.5px/1.7 var(--mono);color:var(--ink-2);word-break:break-word}
.type-props .dot{padding:0 7px;color:var(--line-2)}

/* spacing */
.sp-row{display:grid;grid-template-columns:88px minmax(0,1fr) 72px;align-items:center;gap:14px;padding:7px 22px}
.sp-name{font:12px/1 var(--mono);color:var(--ink)}
.sp-track{min-width:0;overflow:hidden}
.sp-bar{height:12px;max-width:100%;border-radius:3px;background:var(--accent);opacity:.85}
.sp-val{font:12px/1 var(--mono);color:var(--ink-2);text-align:right}

/* rounded */
.rd-row{display:flex;flex-wrap:wrap;gap:20px;padding:22px}
.rd{width:72px}
.rd-box{width:72px;height:72px;background:#eceae8;border:1px solid var(--line-2)}
.rd-name{margin-top:8px;font:12px/1.4 var(--mono);color:var(--ink)}
.rd-val{font:11px/1.4 var(--mono);color:var(--ink-3)}

/* components */
.grid-comps{display:grid;grid-template-columns:repeat(auto-fill,minmax(304px,1fr));gap:16px}
.comp{display:flex;flex-direction:column;overflow:hidden}
.comp-hd,.variant-head{display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:11px 16px;min-height:45px}
.comp-hd{border-bottom:1px solid var(--line)}
.comp-name{font:600 12.5px/1.4 var(--mono);word-break:break-all}
.stage{padding:26px 22px;display:flex;flex-direction:column;align-items:stretch;gap:18px;
  border-bottom:1px solid var(--line)}
.stage-item{max-width:100%;min-width:0}
.variant-label{margin-bottom:7px;font:10px/1 var(--mono);letter-spacing:.11em;text-transform:uppercase;opacity:.55}
.sample{display:inline-block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  font:14px/1.4 var(--sans)}
.comp-props{padding:12px 16px;display:grid;gap:3px;font:11.5px/1.6 var(--mono);color:var(--ink-2)}
.prop{display:flex;gap:10px;min-width:0}
.prop b{flex:0 0 108px;font-weight:400;color:var(--ink-3)}
.prop span{min-width:0;word-break:break-word}
.prop .ref{display:block;font-style:normal;color:var(--ink-3);opacity:.8}
.variant-block{border-top:1px dashed var(--line-2)}
.variant-block .comp-props{padding-top:0}

/* badges */
.badge{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;
  font:600 11px/1.7 var(--mono);white-space:nowrap}
.b-ok{background:var(--ok-bg);color:var(--ok)}
.b-warn{background:var(--warn-bg);color:var(--warn)}
.b-bad{background:var(--bad-bg);color:var(--bad)}
.b-unres{background:var(--bad-bg);color:var(--bad);border:1px dashed currentColor;font-weight:400}

/* document */
.doc{padding:32px 36px;max-width:78ch}
.doc-inner{max-width:70ch}
.doc-inner>*:first-child{margin-top:0}
.doc h1{font-size:26px;line-height:1.2;letter-spacing:-.02em;margin:0 0 14px}
.doc h2{font-size:17px;margin:32px 0 10px;padding-top:16px;border-top:1px solid var(--line)}
.doc h3{font-size:15px;margin:24px 0 8px}
.doc h4{font-size:13.5px;margin:20px 0 6px;color:var(--ink-2)}
.doc p{margin:0 0 14px;color:var(--ink-2)}
.doc ul,.doc ol{margin:0 0 14px;padding-left:22px;color:var(--ink-2)}
.doc li{margin-bottom:6px}
.doc strong{color:var(--ink);font-weight:600}
.doc a{color:var(--accent)}
.doc code{padding:1px 5px;border-radius:5px;background:#f0efed;font:.88em/1.5 var(--mono);color:var(--ink)}
.doc pre{padding:14px 16px;border-radius:8px;background:#f0efed;overflow-x:auto;margin:0 0 16px}
.doc pre code{padding:0;background:none}
.doc blockquote{margin:0 0 16px;padding:2px 0 2px 16px;border-left:3px solid var(--line-2);color:var(--ink-3)}
.doc hr{border:0;border-top:1px solid var(--line);margin:24px 0}

@media (max-width:560px){
  .wrap{padding:32px 16px 72px}
  .doc{padding:22px 20px}
  .sp-row{grid-template-columns:72px minmax(0,1fr) 62px;padding:7px 16px}
  .grid-colors{grid-template-columns:repeat(auto-fill,minmax(136px,1fr))}
  .sw-color{height:72px}
  .prop b{flex-basis:92px}
}
`;

/** Render a parsed design ({ tokens, body }) into a complete HTML document. */
export function renderStyleGuide({ tokens, body }) {
  const colors = tokens.colors && typeof tokens.colors === 'object' ? tokens.colors : {};
  const typography = tokens.typography && typeof tokens.typography === 'object' ? tokens.typography : {};
  const spacing = tokens.spacing && typeof tokens.spacing === 'object' ? tokens.spacing : {};
  const rounded = tokens.rounded && typeof tokens.rounded === 'object' ? tokens.rounded : {};
  const components = tokens.components && typeof tokens.components === 'object' ? tokens.components : {};

  const name = tokens.name ? String(tokens.name) : 'Design System';
  const census = [
    Object.keys(colors).length && plural(Object.keys(colors).length, 'color'),
    Object.keys(typography).length && plural(Object.keys(typography).length, 'type scale'),
    Object.keys(spacing).length && plural(Object.keys(spacing).length, 'spacing step'),
    Object.keys(rounded).length && plural(Object.keys(rounded).length, 'radius', 'radii'),
    Object.keys(components).length && plural(Object.keys(components).length, 'component'),
  ].filter(Boolean).join(' · ');

  const doc = body.trim()
    ? section('document', 'Document', '', `<div class="card doc"><div class="doc-inner">${renderMarkdown(body)}</div></div>`)
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(name)} — style guide</title>
${fontLink(typography)}
<style>${CSS}</style>
</head>
<body>
<main class="wrap">
  <header class="hd">
    <h1>${escapeHtml(name)}</h1>
    ${tokens.description ? `<p class="desc">${escapeHtml(String(tokens.description))}</p>` : ''}
    <div class="meta">
      ${tokens.version ? `<span class="chip">${escapeHtml(String(tokens.version))}</span>` : ''}
      <span class="census">${escapeHtml(census)}</span>
    </div>
  </header>
${colorsSection(colors)}
${typographySection(typography)}
${spacingSection(spacing)}
${roundedSection(rounded)}
${componentsSection(tokens, components)}
${doc}
</main>
</body>
</html>
`;
}

/** Full pipeline: DESIGN.md source text -> HTML document string. */
export function render(text) {
  return renderStyleGuide(parseDesign(text));
}

/* ------------------------------------------------------------------ *
 * CLI
 * ------------------------------------------------------------------ */

const USAGE = 'usage: node render.mjs <path/to/DESIGN.md> [-o output.html]';

function main(argv) {
  const args = argv.slice(2);
  let input = null, output = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-o' || a === '--output') output = args[++i];
    else if (a === '-h' || a === '--help') { console.log(USAGE); return 0; }
    else if (a.startsWith('-')) { console.error(`error: unknown option "${a}"\n${USAGE}`); return 1; }
    else if (!input) input = a;
  }
  if (!input) { console.error(`error: no input file\n${USAGE}`); return 1; }
  if (output == null) output = 'design-preview.html';

  let source;
  const inPath = resolvePath(process.cwd(), input);
  try {
    source = readFileSync(inPath, 'utf8');
  } catch (err) {
    console.error(`error: cannot read ${inPath}: ${err.code === 'ENOENT' ? 'no such file' : err.message}`);
    return 1;
  }

  let html;
  try {
    html = render(source);
  } catch (err) {
    console.error(`error: ${inPath}: ${err.message}`);
    return 1;
  }

  const outPath = resolvePath(process.cwd(), output);
  try {
    writeFileSync(outPath, html, 'utf8');
  } catch (err) {
    console.error(`error: cannot write ${outPath}: ${err.message}`);
    return 1;
  }
  console.log(outPath);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv));
}
