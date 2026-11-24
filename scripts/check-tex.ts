// Every formula in the content must compile in KaTeX (formula sheet, term pairs, key concepts).
// Run: npm run test:math
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { renderTex, splitTex } from '../lib/tex.ts';

const OPEN = /\\\(|\\\[/; // a maths opener left in plain text means a missing closer

let n = 0;
const dir = path.join(process.cwd(), 'content', 'chapters'); // npm runs the tests from the repo root
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
  const ch = JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
  const texts: string[] = [
    ...(ch.hints ?? []).flatMap((h: { lines: string[] }) => h.lines),
    ...(ch.pairs ?? []).map((p: { right: string }) => p.right),
    ...(ch.concepts ?? []).flatMap((c: { points: string[] }) => c.points),
  ];
  for (const t of texts) {
    const parts = splitTex(t);
    const plain = parts.map((p) => ('text' in p ? p.text : '')).join('');
    assert.ok(!OPEN.test(plain), `${file}: unclosed maths in "${t}"`);
    for (const p of parts) {
      if (!('tex' in p)) continue;
      n++;
      assert.doesNotThrow(() => renderTex(p.tex, p.display, true), `${file}: KaTeX can't render "${p.tex}"`);
    }
  }
}
assert.ok(n > 80, `expected the formulas to be in LaTeX, found ${n}`);
console.log(`formulas: ${n} checks passed`);
