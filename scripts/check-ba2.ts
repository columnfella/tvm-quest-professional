// Checks the BA II Plus emulator (lib/ba2.ts) keystroke by keystroke against known answers.
// Run: npm run test:math
import assert from 'node:assert/strict';
import { BA2, type Key } from '../lib/ba2.ts';

let n = 0;
const near = (got: number, want: number, tol: number, label: string) => {
  n++;
  assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, want ${want}`);
};
const is = (got: unknown, want: unknown, label: string) => { n++; assert.equal(got, want, label); };

/** Types a number: digits, decimal point, and +|− for negatives. */
const num = (v: string): Key[] => {
  const neg = v.startsWith('-');
  const keys = [...(neg ? v.slice(1) : v)].map((c) => c as Key);
  return neg ? [...keys, 'NEG'] : keys;
};
/** Builds a key sequence: strings that look like numbers are typed digit by digit. */
const seq = (...parts: (Key | string)[]): Key[] => parts.flatMap((p) => (/^-?[\d.]+$/.test(p) ? num(p) : [p as Key]));
const run = (...parts: (Key | string)[]) => new BA2().pressAll(seq(...parts));
const on = (c: BA2, ...parts: (Key | string)[]) => c.pressAll(seq(...parts));

// ---------- arithmetic ----------
is(run('3', 'ADD', '2', 'MUL', '4', 'EQ').x, 20, 'Chn: 3 + 2 × 4 = 20 (left to right)');
{
  const c = new BA2();
  on(c, '2ND', '.', 'DOWN', 'DOWN', 'DOWN', 'DOWN', '2ND', 'ENTER', '2ND', 'CPT'); // FORMAT → AOS
  is(c.aos, true, 'FORMAT: SET switches to AOS');
  is(on(c, '3', 'ADD', '2', 'MUL', '4', 'EQ').x, 11, 'AOS: 3 + 2 × 4 = 11');
}
is(run('(', '3', 'ADD', '2', ')', 'MUL', '4', 'EQ').x, 20, 'parentheses');
is(run('2', 'POW', '10', 'EQ').x, 1024, 'y^x');
near(run('27', 'INV', 'POW', '3', 'EQ').x, 3, 1e-12, 'INV y^x is x-th root');
is(run('9', 'SQRT').x, 3, '√x');
is(run('4', 'SQ').x, 16, 'x²');
is(run('4', 'RECIP').x, 0.25, '1/x');
near(run('1', 'LN').x, 0, 1e-12, 'LN');
near(run('1', '2ND', 'LN').x, Math.E, 1e-12, '2ND eˣ');
near(run('30', '2ND', '(').x, 0.5, 1e-12, '2ND SIN in degrees');
is(run('5', '2ND', 'RECIP').x, 120, '2ND x!');
is(run('5', '2ND', 'MUL', '2', 'EQ').x, 10, '2ND nCr');
is(run('5', '2ND', 'DIV', '2', 'EQ').x, 20, '2ND nPr');
is(run('200', 'ADD', '5', '%', 'EQ').x, 210, '% inside an addition');
is(run('5', 'NEG', 'EQ').x, -5, '+|− on an entry');
is(run('123', 'RIGHT', 'EQ').x, 12, '→ deletes the last digit');
is(run('1', 'DIV', '3', 'EQ').display().text, '0.33', 'display: 2 decimals by default');
is(run('1234567', 'EQ').display().text, '1,234,567.00', 'display: thousands separators');
is(run('1', 'DIV', '0', 'EQ').display().text, 'Error 2', 'divide by zero');
{
  const c = run('1', 'DIV', '0', 'EQ');
  on(c, 'CEC');
  is(c.display().text, '0.00', 'CE/C clears an error');
}
is(run('42', 'STO', '3', 'CEC', 'CEC', 'RCL', '3').x, 42, 'STO / RCL');
is(run('6', 'MUL', '7', 'EQ', 'CEC', '2ND', 'EQ').x, 42, '2ND ANS');
{
  const c = run('2', 'ADD', '2ND', '%', '3', 'EQ'); // constant + 3
  is(c.x, 5, 'K: first result');
  is(on(c, '10', 'EQ').x, 13, 'K: constant reused');
}
is(run('5', 'ADD', 'MUL', '3', 'EQ').x, 15, 'a second operator replaces the first');

// ---------- TVM ----------
near(run('10', 'N', '5', 'IY', '-100', 'PV', '0', 'PMT', 'CPT', 'FV').x, 162.889463, 1e-5, 'FV of $100 at 5% for 10 years');
{
  // mortgage: P/Y = 12, $200,000 over 30 years at 6%
  const c = new BA2();
  on(c, '2ND', 'IY', '12', 'ENTER', '2ND', 'CPT');
  is(c.py, 12, 'P/Y set');
  is(c.cy, 12, 'C/Y follows P/Y');
  on(c, '30', '2ND', 'N', 'N', '6', 'IY', '200000', 'PV', '0', 'FV', 'CPT', 'PMT');
  is(c.tvm.N, 360, 'xP/Y: 30 × 12 = 360');
  near(c.x, -1199.101050, 1e-5, 'mortgage payment');
  is(c.display().label, 'PMT', 'display shows PMT=');
  is(c.display().mark, '*', 'computed value is marked *');
  on(c, '2ND', 'PV'); // AMORT, P1 = 1
  on(c, 'DOWN', '12', 'ENTER', 'DOWN'); // P2 = 12, then BAL
  near(c.x, 197543.98, 0.05, 'AMORT: balance after year 1');
  on(c, 'DOWN');
  near(c.x, -2456.02, 0.05, 'AMORT: principal in year 1');
  on(c, 'DOWN');
  near(c.x, -11933.19, 0.05, 'AMORT: interest in year 1');
  on(c, 'UP', 'UP', 'UP', 'UP', 'CPT'); // P1 → next year
  is(c.amort.p1, 13, 'AMORT: CPT at P1 moves to the next range');
  is(c.amort.p2, 24, 'AMORT: P2 moves too');
}
{
  // I/Y from a loan: $10,000, 48 monthly payments of $250
  const c = new BA2();
  on(c, '2ND', 'IY', '12', 'ENTER', '2ND', 'CPT', '48', 'N', '10000', 'PV', '-250', 'PMT', '0', 'FV', 'CPT', 'IY');
  near(c.x, 9.2418, 0.0001, 'I/Y of a car loan');
}
{
  // BGN annuity due: 10 payments of $100 at 8%, PV
  const c = new BA2();
  on(c, '2ND', 'PMT', '2ND', 'ENTER', '2ND', 'CPT');
  is(c.bgn, true, 'BGN set');
  on(c, '10', 'N', '8', 'IY', '-100', 'PMT', '0', 'FV', 'CPT', 'PV');
  near(c.x, 724.6888, 1e-4, 'PV of an annuity due');
}
{
  // C/Y ≠ P/Y: monthly payments, interest compounded semiannually (Canadian mortgage)
  const c = new BA2();
  on(c, '2ND', 'IY', '12', 'ENTER', 'DOWN', '2', 'ENTER', '2ND', 'CPT');
  on(c, '300', 'N', '6', 'IY', '100000', 'PV', '0', 'FV', 'CPT', 'PMT');
  near(c.x, -639.81, 0.01, 'C/Y = 2, P/Y = 12 payment');
}
is(run('0', 'N', 'CPT', 'IY').display().text, 'Error 5', 'no solution → Error 5');
{
  const c = run('5', 'N', '2ND', 'FV');
  is(c.tvm.N, 0, 'CLR TVM');
}

// ---------- cash flows ----------
{
  const c = new BA2();
  on(c, 'CF', '-1000', 'ENTER', 'DOWN', '300', 'ENTER', 'DOWN', '4', 'ENTER');
  is(c.flows.length, 1, 'CF: one flow group');
  is(c.flows[0].f, 4, 'CF: frequency 4');
  on(c, 'NPV', '10', 'ENTER', 'DOWN', 'CPT');
  near(c.x, -49.04, 0.005, 'NPV at 10%');
  on(c, 'IRR', 'CPT');
  near(c.x, 7.7138, 0.001, 'IRR');
  on(c, 'CF', 'DOWN', '2ND', 'DOWN'); // INS before C01
  is(c.flows.length, 2, 'CF: INS adds a row');
  on(c, '2ND', 'UP');
  is(c.flows.length, 1, 'CF: DEL removes it');
  on(c, '2ND', 'CEC');
  is(c.flows.length, 0, 'CF: CLR WORK');
}
is(run('CF', '100', 'ENTER', 'IRR', 'CPT').display().text, 'Error 5', 'IRR with no sign change → Error 5');

// ---------- other worksheets ----------
{
  const c = run('2ND', '2', '12', 'ENTER', 'DOWN', 'DOWN', '12', 'ENTER', 'UP', 'CPT');
  near(c.x, 12.6825, 1e-4, 'ICONV: 12% monthly → EFF');
}
{
  const c = run('2ND', '1', '1.0124', 'ENTER', 'DOWN', '12.3124', 'ENTER', 'DOWN', 'CPT');
  is(c.x, 365, 'DATE: Jan 1 to Dec 31, 2024');
  on(c, 'UP', 'UP');
  is(c.display().text, '01-01-2024 MON', 'DATE: shown with the weekday');
  on(c, 'DOWN', 'DOWN', 'DOWN', '2ND', 'ENTER', 'UP', 'CPT');
  is(c.x, 360, 'DATE: 30/360 method');
}
is(run('2ND', '1', '2.3024', 'ENTER').display().text, 'Error 6', 'DATE: Feb 30 is invalid');
{
  // TI guidebook example: settlement 6-12-2006, 7% coupon, redemption 12-31-2007, yield 8%, ACT, 2/Y
  const c = run('2ND', '9', '6.1206', 'ENTER', 'DOWN', '7', 'ENTER', 'DOWN', '12.3107', 'ENTER', 'DOWN', 'DOWN', 'DOWN', 'DOWN', '8', 'ENTER', 'DOWN', 'CPT');
  near(c.x, 98.56, 0.005, 'BOND: price');
  on(c, 'DOWN');
  near(c.x, 3.15, 0.005, 'BOND: accrued interest');
  on(c, 'UP', 'UP', 'CPT');
  near(c.x, 8, 1e-6, 'BOND: yield back from the price');
}
{
  // TI guidebook example: SL, life 31.5 years, starting month 3.5, cost 1,000,000
  const c = run('2ND', '4', 'DOWN', '31.5', 'ENTER', 'DOWN', '3.5', 'ENTER', 'DOWN', 'DOWN', '1000000', 'ENTER', 'DOWN', 'DOWN');
  near(c.x, 25132.28, 0.005, 'DEPR SL: year 1');
  on(c, 'DOWN');
  near(c.x, 974867.72, 0.005, 'DEPR SL: book value');
  on(c, 'UP', 'UP', 'UP', 'UP', 'CPT', 'DOWN', 'DOWN', 'DOWN');
  near(c.x, 31746.03, 0.005, 'DEPR SL: year 2 is a full year');
}
{
  // SYD, 5-year life, full first year: 15,000 cost, 0 salvage → year 1 = 5,000
  const c = run('2ND', '4', '2ND', 'ENTER', 'DOWN', '5', 'ENTER', 'DOWN', 'DOWN', 'DOWN', '15000', 'ENTER', 'DOWN', 'DOWN');
  near(c.x, 5000, 1e-6, 'DEPR SYD: year 1');
}
near(run('2ND', '5', '100', 'ENTER', 'DOWN', '125', 'ENTER', 'DOWN', 'CPT').x, 25, 1e-9, 'Δ%: percent change');
near(run('2ND', '6', '1000', 'ENTER', 'DOWN', '5', 'ENTER', 'DOWN', '15', 'ENTER', 'DOWN', 'DOWN', 'CPT').x, 100, 1e-9, 'BRKEVN: break-even quantity');
near(run('2ND', '3', '75', 'ENTER', 'DOWN', '100', 'ENTER', 'DOWN', 'CPT').x, 25, 1e-9, 'PROFIT: margin');
{
  const c = run('2ND', '7', '1', 'ENTER', 'DOWN', '2', 'ENTER', 'DOWN', '2', 'ENTER', 'DOWN', '4', 'ENTER', 'DOWN', '3', 'ENTER', 'DOWN', '6', 'ENTER');
  is(c.data.length, 3, 'DATA: three points');
  const s = c.stats();
  near(s.b, 2, 1e-12, 'STAT LIN: slope');
  near(s.a, 0, 1e-12, 'STAT LIN: intercept');
  near(s.r, 1, 1e-12, 'STAT LIN: r');
  near(s.Sx, 1, 1e-12, 'STAT: Sx');
  on(c, '2ND', '8');
  is(c.display().text, 'LIN', 'STAT opens on the regression type');
}
is(run('2ND', '0', 'DOWN', '7', 'ENTER').mem[1], 7, 'MEM worksheet');
{
  const c = run('2ND', '.', '4', 'ENTER', '2ND', 'CPT', '1', 'DIV', '3', 'EQ');
  is(c.display().text, '0.3333', 'FORMAT: DEC = 4');
}
{
  const c = run('5', 'N', '2ND', 'NEG', 'ENTER');
  is(c.tvm.N, 0, 'RESET clears everything');
  is(c.dec, 2, 'RESET restores 2 decimals');
}
is(run('ONOFF').display().text, '', 'OFF blanks the display');

console.log(`ba ii plus: ${n} checks passed`);
