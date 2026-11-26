// Finds questions whose answer choices refer to other choices ("Statements a and c are correct", "All of the
// statements above are correct") and marks them "shuffle": false in content/chapters/*.json, so their letters always
// match. Rule: lib/choices.ts.
//
//   node --no-warnings scripts/fixed-order.ts          check only: lists unmarked questions, exits 1 if any (part of test:math)
//   node --no-warnings scripts/fixed-order.ts --write  marks them in the chapter files
import fs from 'node:fs';
import path from 'node:path';
import { refersToChoices } from '../lib/choices.ts';

// the rule itself: real references must be caught, ordinary wording must not
const MUST = ['Statements a and c are correct.', 'All of the statements above are correct.', 'None of the statements above is necessarily true.', 'All of the above', 'None of the above', 'You would be indifferent between choices a and c since their EARs match', 'All three of the statements above must hold for equilibrium to exist', 'a and b are correct', 'Statement b is true'];
const MUST_NOT = ['The bond is currently selling at a price below its par value.', 'Investors can expect to earn returns above those predicted by the SML', 'A proxy statement', 'All common stocks fall into one of three classes: A, B, and C.', 'Always rated below investment grade', 'Both are financing decisions', 'Choice 1, if the payments were made at the end of each month.', 'Stock A must have both a higher dividend yield and a higher capital gains yield'];
const ruleBad = [...MUST.filter((c) => !refersToChoices(c)).map((c) => `missed: ${c}`), ...MUST_NOT.filter(refersToChoices).map((c) => `false alarm: ${c}`)];
if (ruleBad.length) { console.error('fixed-order rule is wrong:\n  ' + ruleBad.join('\n  ')); process.exit(1); }

type Q = { id?: string; question?: string; choices?: unknown[]; shuffle?: boolean };
const write = process.argv.includes('--write');
const dir = path.join(process.cwd(), 'content', 'chapters');
let unmarked = 0, marked = 0, already = 0;

for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const full = path.join(dir, file);
  const raw = fs.readFileSync(full, 'utf8');
  const data = JSON.parse(raw) as { questions?: Q[] };
  let changed = false;
  (data.questions ?? []).forEach((q, i) => {
    const choices = (Array.isArray(q.choices) ? q.choices : []).map(String);
    const refs = choices.filter(refersToChoices);
    if (!refs.length) return;
    if (q.shuffle === false) { already++; return; }
    const label = `${file} question ${q.id ?? `#${i + 1}`}: "${refs[0].slice(0, 60)}"`;
    if (write) { q.shuffle = false; changed = true; marked++; console.log('marked ', label); }
    else { unmarked++; console.log('needs "shuffle": false ', label); }
  });
  if (changed) {
    const nl = raw.includes('\r\n') ? '\r\n' : '\n';
    fs.writeFileSync(full, JSON.stringify(data, null, 2).replace(/\n/g, nl) + (raw.endsWith('\n') ? nl : ''));
  }
}

if (write) console.log(`fixed order: marked ${marked} question(s), ${already} already marked`);
else if (unmarked) { console.error(`fixed order: ${unmarked} question(s) refer to other choices but can still be shuffled. Run: node --no-warnings scripts/fixed-order.ts --write`); process.exit(1); }
else console.log(`fixed order OK: ${already} question(s) keep their choice order`);
