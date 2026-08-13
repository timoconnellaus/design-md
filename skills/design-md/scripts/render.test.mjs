/**
 * Tests for render.mjs. Run: node --test  (from this directory)
 * The only fixture is ../references/example.md.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  parseYaml,
  parseDesign,
  resolveValue,
  resolveComponent,
  contrastRatio,
  relativeLuminance,
  hexToRgb,
  renderMarkdown,
  groupComponents,
  render,
} from './render.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, '..', 'references', 'example.md');
const SOURCE = readFileSync(FIXTURE, 'utf8');
const design = parseDesign(SOURCE);
const html = render(SOURCE);

/* ---------------------------------------------------------------- *
 * front matter parsing
 * ---------------------------------------------------------------- */

test('front matter: scalars', () => {
  assert.equal(design.tokens.version, 'alpha');
  assert.equal(design.tokens.name, 'DevFocus Dark');
  assert.match(design.tokens.description, /^A focused, minimal dark interface/);
});

test('front matter: colors are quoted hex strings', () => {
  assert.equal(design.tokens.colors.primary, '#4d7fff');
  assert.equal(design.tokens.colors['on-primary'], '#0b1326');
  assert.equal(design.tokens.colors.error, '#ffb4ab');
  assert.equal(Object.keys(design.tokens.colors).length, 7);
});

test('front matter: typography composites keep dimension strings, numeric weights', () => {
  const h = design.tokens.typography['headline-lg'];
  assert.deepEqual(h, {
    fontFamily: 'Inter',
    fontSize: '32px',
    fontWeight: 600,
    lineHeight: 1.2,
    letterSpacing: '-0.02em',
  });
  assert.equal(design.tokens.typography['label-sm'].fontFamily, 'JetBrains Mono');
  assert.equal(design.tokens.typography['label-sm'].lineHeight, 1);
  assert.equal(Object.keys(design.tokens.typography).length, 3);
});

test('front matter: rounded and spacing scales', () => {
  assert.equal(design.tokens.rounded.sm, '4px');
  assert.equal(design.tokens.rounded.full, '9999px');
  assert.deepEqual(Object.keys(design.tokens.spacing), ['xs', 'sm', 'md', 'lg', 'xl']);
  assert.equal(design.tokens.spacing.xl, '64px');
});

test('front matter: components keep raw token references', () => {
  assert.equal(design.tokens.components['button-primary'].backgroundColor, '{colors.primary}');
  assert.equal(design.tokens.components['button-primary'].padding, '12px');
  assert.equal(design.tokens.components.divider.height, '1px');
  assert.equal(Object.keys(design.tokens.components).length, 6);
});

test('front matter: body starts after the closing delimiter', () => {
  assert.match(design.body, /^# DevFocus Dark/);
  assert.ok(!design.body.includes('fontFamily'));
});

test('YAML subset: comments, quoting, numbers, blank lines', () => {
  const y = parseYaml([
    '# leading comment',
    'name: Plain Scalar   # trailing comment',
    "quoted: 'single'",
    'dquoted: "a: b"',
    '',
    'nested:',
    '  # comment inside a map',
    '  a: 16px',
    '  deep:',
    '    b: 700',
    '    c: 1.6',
    'after: back-at-root',
  ].join('\n'));
  assert.deepEqual(y, {
    name: 'Plain Scalar',
    quoted: 'single',
    dquoted: 'a: b',
    nested: { a: '16px', deep: { b: 700, c: 1.6 } },
    after: 'back-at-root',
  });
});

test('missing front matter throws', () => {
  assert.throws(() => parseDesign('# Just a heading\n\nNo tokens here.\n'), /front matter/i);
  assert.throws(() => parseDesign('---\nname: X\nnever closed\n'), /front matter/i);
});

/* ---------------------------------------------------------------- *
 * token reference resolution
 * ---------------------------------------------------------------- */

test('token refs resolve against the tree', () => {
  const t = design.tokens;
  assert.equal(resolveValue(t, '{colors.primary}').value, '#4d7fff');
  assert.equal(resolveValue(t, '{rounded.full}').value, '9999px');
  assert.equal(resolveValue(t, '12px').value, '12px'); // literal passes through
});

test('button-primary backgroundColor resolves to #4d7fff', () => {
  const c = resolveComponent(design.tokens, design.tokens.components['button-primary']);
  assert.equal(c.backgroundColor.value, '#4d7fff');
  assert.equal(c.backgroundColor.unresolved, null);
  assert.equal(c.textColor.value, '#0b1326');
  assert.equal(c.rounded.value, '8px');
  assert.equal(c.padding.value, '12px');
});

test('composite typography ref resolves to the whole object', () => {
  const c = resolveComponent(design.tokens, design.tokens.components['button-primary']);
  assert.equal(c.typography.value.fontFamily, 'JetBrains Mono');
  assert.equal(c.typography.value.fontSize, '12px');
  assert.equal(c.typography.value.fontWeight, 500);
});

test('missing refs are reported, not thrown', () => {
  const r = resolveValue(design.tokens, '{colors.nope}');
  assert.equal(r.unresolved, '{colors.nope}');
  assert.equal(r.value, '{colors.nope}');
});

test('reference cycles terminate', () => {
  const tree = { a: { x: '{b.y}' }, b: { y: '{a.x}' } };
  const r = resolveValue(tree, '{a.x}');
  assert.ok(r.unresolved, 'cycle should be flagged unresolved');
});

test('variant grouping nests <base>-<suffix> under its base', () => {
  const groups = groupComponents(['button', 'button-primary', 'button-primary-hover', 'card']);
  const button = groups.find((g) => g.base === 'button');
  assert.deepEqual(groups.map((g) => g.base), ['button', 'card']);
  assert.deepEqual(button.variants.map((v) => v.suffix), ['primary', 'primary-hover']);
  // the fixture has no variants: button-primary/-secondary share no defined base
  assert.deepEqual(
    groupComponents(Object.keys(design.tokens.components)).map((g) => g.base),
    Object.keys(design.tokens.components),
  );
});

/* ---------------------------------------------------------------- *
 * contrast math
 * ---------------------------------------------------------------- */

test('contrast: white on black is 21:1', () => {
  assert.equal(contrastRatio('#ffffff', '#000000'), 21);
  assert.equal(contrastRatio('#000000', '#ffffff'), 21);
  assert.equal(contrastRatio('#fff', '#000'), 21); // 3-digit hex
  assert.equal(contrastRatio('#ffffff', '#ffffff'), 1);
});

test('contrast: relative luminance endpoints', () => {
  assert.equal(relativeLuminance(hexToRgb('#ffffff')), 1);
  assert.equal(relativeLuminance(hexToRgb('#000000')), 0);
  assert.equal(hexToRgb('#4d7fff').join(','), '77,127,255');
  assert.equal(hexToRgb('not-a-color'), null);
  assert.equal(contrastRatio('#4d7fff', 'teal'), null);
});

test('contrast: fixture pair button-primary (#4d7fff on #0b1326)', () => {
  const c = resolveComponent(design.tokens, design.tokens.components['button-primary']);
  const ratio = contrastRatio(c.backgroundColor.value, c.textColor.value);
  assert.ok(Math.abs(ratio - 5.1) < 0.05, `expected ~5.10:1, got ${ratio}`);
  assert.ok(ratio >= 4.5, 'fixture is lint-clean, so every pair should pass AA');
  assert.match(html, /5\.10:1 AA/);
});

test('contrast: every fixture component pair passes AA in the output', () => {
  for (const [name, def] of Object.entries(design.tokens.components)) {
    const c = resolveComponent(design.tokens, def);
    if (!c.backgroundColor || !c.textColor) continue;
    const ratio = contrastRatio(c.backgroundColor.value, c.textColor.value);
    assert.ok(ratio >= 4.5, `${name}: ${ratio}`);
  }
  assert.ok(!html.includes('class="badge b-bad"'), 'no failing contrast badge expected for the fixture');
});

/* ---------------------------------------------------------------- *
 * markdown
 * ---------------------------------------------------------------- */

test('markdown: fixture headings and bold appear in the output HTML', () => {
  const body = renderMarkdown(design.body);
  assert.ok(body.includes('<h1>DevFocus Dark</h1>'));
  assert.ok(body.includes('<h2>Overview</h2>'));
  assert.ok(body.includes('<h2>Do&#039;s and Don&#039;ts</h2>') || body.includes("<h2>Do's and Don'ts</h2>"));
  assert.ok(body.includes('<strong>Primary</strong>'));
  assert.ok(body.includes('<li><strong>Headlines</strong>'));
  // and they survive into the full page
  assert.ok(html.includes('<h2>Overview</h2>'));
  assert.ok(html.includes('<strong>Primary</strong>'));
});

test('markdown: list-item continuation lines join the item', () => {
  const out = renderMarkdown(design.body);
  assert.match(out, /raised tonal panel\. Both 8px radius, 12px padding\.<\/li>/);
});

test('markdown: block constructs', () => {
  const out = renderMarkdown([
    '# H1', '## H2', '### H3', '#### H4', '',
    'A *italic* and **bold** and `code` and [link](https://example.com).', '',
    '- one', '- two', '',
    '1. first', '2. second', '',
    '> quoted', '',
    '---', '',
    '```js', 'const x = 1 < 2;', '```',
  ].join('\n'));
  assert.ok(out.includes('<h1>H1</h1>') && out.includes('<h4>H4</h4>'));
  assert.ok(out.includes('<em>italic</em>') && out.includes('<strong>bold</strong>'));
  assert.ok(out.includes('<code>code</code>'));
  assert.ok(out.includes('<a href="https://example.com">link</a>'));
  assert.ok(out.includes('<ul><li>one</li><li>two</li></ul>'));
  assert.ok(out.includes('<ol><li>first</li><li>second</li></ol>'));
  assert.ok(out.includes('<blockquote><p>quoted</p></blockquote>'));
  assert.ok(out.includes('<hr>'));
  assert.ok(out.includes('<pre><code>const x = 1 &lt; 2;</code></pre>'));
});

test('markdown: raw HTML is escaped, never passed through', () => {
  const out = renderMarkdown('Danger <script>alert(1)</script> & <b>bold</b>');
  assert.ok(!out.includes('<script>'));
  assert.ok(out.includes('&lt;script&gt;') && out.includes('&amp;'));
});

/* ---------------------------------------------------------------- *
 * whole page
 * ---------------------------------------------------------------- */

test('page: shell, chrome and census', () => {
  assert.match(html, /^<!doctype html>/);
  assert.ok(html.includes('<title>DevFocus Dark — style guide</title>'));
  assert.ok(html.includes('<h1>DevFocus Dark</h1>'));
  assert.ok(html.includes('7 colors · 3 type scales · 5 spacing steps · 3 radii · 6 components'));
  for (const id of ['colors', 'typography', 'spacing', 'rounded', 'components', 'document']) {
    assert.ok(html.includes(`id="${id}"`), `missing section ${id}`);
  }
});

test('page: tokens are rendered, not just listed', () => {
  assert.ok(html.includes('background:#4d7fff'), 'primary swatch');
  assert.ok(html.includes('background-color:#4d7fff'), 'button-primary sample fill');
  assert.ok(html.includes('border-radius:9999px'), 'rounded.full swatch');
  assert.ok(html.includes('The quick brown fox jumps over the lazy dog'), 'type specimen');
  assert.ok(html.includes(">button-primary<") && html.includes('>divider<'));
  assert.ok(html.includes('background:#0b1326'), 'component stage uses colors.surface');
});

test('page: one deduped Google Fonts stylesheet for the named families', () => {
  const links = html.match(/<link rel="stylesheet"[^>]*>/g) || [];
  assert.equal(links.length, 1);
  assert.match(links[0], /family=Inter:wght@400;500;600;700/);
  assert.match(links[0], /family=JetBrains\+Mono:wght@400;500;600;700/);
  assert.equal((links[0].match(/family=Inter:/g) || []).length, 1);
  // fallbacks so it degrades offline
  assert.ok(html.includes("'Inter', system-ui"));
  assert.ok(html.includes("'JetBrains Mono', ui-monospace"));
});

test('page: no unresolved {...} references escape into the HTML', () => {
  const refs = html.match(/\{[A-Za-z][\w-]*(?:\.[\w-]+)+\}/g) || [];
  assert.deepEqual(refs, []);
  assert.ok(!html.includes('class="badge b-unres"'), 'no unresolved badge expected for the fixture');
});

test('page: is self-contained apart from the fonts stylesheet', () => {
  const urls = html.match(/https?:\/\/[^"'\s)]+/g) || [];
  for (const u of urls) assert.match(u, /^https:\/\/fonts\.(googleapis|gstatic)\.com/);
  assert.ok(!/<script/i.test(html), 'no scripts');
  assert.ok(html.includes('<style>'), 'CSS is inline');
});

/* ---------------------------------------------------------------- *
 * CLI
 * ---------------------------------------------------------------- */

const CLI = join(HERE, 'render.mjs');
const run = (args, opts = {}) =>
  execFileSync(process.execPath, [CLI, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });

test('cli: writes the file and prints its absolute path', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'design-md-')), 'out.html');
  const printed = run([FIXTURE, '-o', out]).trim();
  assert.equal(printed, out);
  assert.match(readFileSync(out, 'utf8'), /DevFocus Dark/);
});

test('cli: exits 1 with a message when front matter is missing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'design-md-'));
  const bad = join(dir, 'NO-FRONTMATTER.md');
  writeFileSync(bad, '# Nothing but prose\n\nNo YAML here.\n');
  try {
    run([bad, '-o', join(dir, 'out.html')]);
    assert.fail('expected a non-zero exit');
  } catch (err) {
    assert.equal(err.status, 1);
    assert.match(err.stderr, /front matter/i);
  }
});

test('cli: exits 1 when the input file cannot be read', () => {
  try {
    run([join(HERE, 'does-not-exist.md')]);
    assert.fail('expected a non-zero exit');
  } catch (err) {
    assert.equal(err.status, 1);
    assert.match(err.stderr, /cannot read/i);
  }
});

test('cli: exits 1 with usage when no input is given', () => {
  try {
    run([]);
    assert.fail('expected a non-zero exit');
  } catch (err) {
    assert.equal(err.status, 1);
    assert.match(err.stderr, /usage: node render\.mjs/);
  }
});
