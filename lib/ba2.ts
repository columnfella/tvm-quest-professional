// A keystroke-level model of the Texas Instruments BA II Plus financial calculator.
// No React here: components/BA2.tsx draws the keypad and display, scripts/check-ba2.ts tests it.
// The TVM and cash-flow maths reuse lib/tvm.ts and lib/calc.ts (already covered by their own tests).
//
// What it models: chain (Chn) and algebraic (AOS) arithmetic with parentheses, memories, the 2ND and INV
// shifts, constant (K) calculations, and every worksheet of the BA II Plus: TVM keys with P/Y, C/Y and BGN,
// AMORT, CF / NPV / IRR, DATA / STAT (LIN, Ln, EXP, PWR, 1-V), BOND, DEPR (SL, SYD, DB, DBX), Δ%,
// BRKEVN, DATE, ICONV, PROFIT, MEM and FORMAT (decimals, DEG/RAD, date and number formats, Chn/AOS).
import { irr, npv } from './calc.ts';
import { solve, type TvmKey } from './tvm.ts';

export type Key =
  | '2ND' | 'CPT' | 'ENTER' | 'UP' | 'DOWN'
  | 'ONOFF' | 'CF' | 'NPV' | 'IRR' | 'RIGHT'
  | 'N' | 'IY' | 'PV' | 'PMT' | 'FV'
  | '%' | 'SQRT' | 'SQ' | 'RECIP' | 'DIV'
  | 'INV' | '(' | ')' | 'POW' | 'MUL'
  | 'LN' | '7' | '8' | '9' | 'SUB'
  | 'STO' | '4' | '5' | '6' | 'ADD'
  | 'RCL' | '1' | '2' | '3' | 'EQ'
  | 'CEC' | '0' | '.' | 'NEG';

/** What each key does after 2ND (as printed above the key). */
export const SECOND: Partial<Record<Key, string>> = {
  CPT: 'QUIT', ENTER: 'SET', UP: 'DEL', DOWN: 'INS',
  N: 'xP/Y', IY: 'P/Y', PV: 'AMORT', PMT: 'BGN', FV: 'CLR TVM',
  '%': 'K', SQRT: 'ROUND', SQ: 'RAND', RECIP: 'x!', DIV: 'nPr',
  INV: 'HYP', '(': 'SIN', ')': 'COS', POW: 'TAN', MUL: 'nCr',
  LN: 'eˣ', '7': 'DATA', '8': 'STAT', '9': 'BOND',
  '4': 'DEPR', '5': 'Δ%', '6': 'BRKEVN',
  '1': 'DATE', '2': 'ICONV', '3': 'PROFIT', EQ: 'ANS',
  CEC: 'CLR WORK', '0': 'MEM', '.': 'FORMAT', NEG: 'RESET',
};

type Op = 'ADD' | 'SUB' | 'MUL' | 'DIV' | 'POW' | 'ROOT' | 'NPR' | 'NCR';
const PREC: Record<Op, number> = { ADD: 1, SUB: 1, MUL: 2, DIV: 2, POW: 3, ROOT: 3, NPR: 4, NCR: 4 };

type WsId = 'PY' | 'BGN' | 'AMORT' | 'CF' | 'NPV' | 'IRR' | 'DATA' | 'STAT' | 'BOND' | 'DEPR' | 'DELTA' | 'BRKEVN' | 'DATE' | 'ICONV' | 'PROFIT' | 'MEM' | 'FORMAT';

/** One line of a worksheet. `kind`: in = enter a value, calc = enter or compute, out = computed, set = cycles with SET. */
type Item = {
  label: string;
  kind: 'in' | 'calc' | 'out' | 'set';
  date?: boolean;
  get: () => number | string;
  set?: (v: number) => string | void; // returns an error message to reject the value
  cpt?: () => number | null; // compute (calc items, or an "advance" action on out/in items)
  cycle?: () => void; // SET
};

type Flow = { c: number; f: number };
type Pair = { x: number; y: number };

export type Display = {
  text: string;
  label: string | null;
  mark: '=' | '*' | null;
  ind: { second: boolean; inv: boolean; hyp: boolean; compute: boolean; enter: boolean; set: boolean; up: boolean; down: boolean; del: boolean; ins: boolean; bgn: boolean; rad: boolean };
};

const DAY = 86400000;
const MONTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const WEEK = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const monthDays = (y: number, m: number) => (m === 2 && isLeap(y) ? 29 : MONTHS[m - 1]);
const toSerial = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / DAY);
const fromSerial = (n: number) => { const t = new Date(n * DAY); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; };
/** US 30/360 day count. */
function days360(a: number, b: number) {
  const p = fromSerial(a), q = fromSerial(b);
  let d1 = p.d, d2 = q.d;
  if (d1 === 31) d1 = 30;
  if (d2 === 31 && d1 === 30) d2 = 30;
  return (q.y - p.y) * 360 + (q.m - p.m) * 30 + (d2 - d1);
}
/** Moves a date by whole months; month-end dates stay at month-end (coupon schedules). */
function addMonths(n: number, k: number, endOfMonth: boolean) {
  const { y, m, d } = fromSerial(n);
  const t = (y * 12 + (m - 1)) + k;
  const ny = Math.floor(t / 12), nm = (t % 12) + 1;
  return toSerial(ny, nm, endOfMonth ? monthDays(ny, nm) : Math.min(d, monthDays(ny, nm)));
}

function fact(n: number) { let r = 1; for (let k = 2; k <= n; k++) r *= k; return r; }

export class BA2 {
  // ---- power, shifts, errors ----
  on = true;
  second = false;
  inv = false;
  hyp = false;
  cptPending = false;
  pending: 'STO' | 'RCL' | 'RESET' | null = null;
  error: string | null = null;

  // ---- display and arithmetic ----
  x = 0;
  entry: string | null = null;
  tag: { label: string; mark: '=' | '*' | null } | null = null;
  vals: number[] = [];
  ops: (Op | '(')[] = [];
  lastWasOp = false;
  kFlag = false;
  konst: { op: Op; b: number } | null = null;
  ans = 0;
  mem: number[] = Array(10).fill(0);

  // ---- settings (FORMAT) ----
  dec = 2;
  rad = false;
  euDate = false;
  euNum = false;
  aos = false;

  // ---- worksheets ----
  ws: WsId | null = null;
  idx = 0;
  wsMark: '=' | '*' | null = null;
  tvm: Record<TvmKey, number> = { N: 0, IY: 0, PV: 0, PMT: 0, FV: 0 };
  py = 1;
  cy = 1;
  bgn = false;
  amort = { p1: 1, p2: 1 };
  cf0 = 0;
  flows: Flow[] = [];
  npvI = 0;
  npvVal = 0;
  irrVal = 0;
  data: Pair[] = [];
  statMode = 0; // index into STAT_MODES
  statXp = 0;
  statYp = 0;
  bond = { sdt: toSerial(1990, 12, 31), cpn: 0, rdt: toSerial(1990, 12, 31), rv: 100, act: true, two: true, yld: 0, pri: 0 };
  depr = { method: 0, db: 200, lif: 1, m01: 1, yr: 1, cst: 0, sal: 0 };
  delta = { old: 0, nw: 0, pct: 0, pd: 1 };
  brk = { fc: 0, vc: 0, p: 0, pft: 0, q: 0 };
  date = { dt1: toSerial(1990, 12, 31), dt2: toSerial(1990, 12, 31), dbd: 0, act: true };
  iconv = { nom: 0, eff: 0, cy: 1 };
  profit = { cst: 0, sel: 0, mar: 0 };

  /** Bumped whenever a calculation finishes, with the value and a label: lets the UI offer the result. */
  result: { value: number; label: string; seq: number } = { value: 0, label: '', seq: 0 };

  // =====================================================================================
  // Keys
  // =====================================================================================

  press(key: Key): void {
    if (key === 'ONOFF') { this.power(); return; }
    if (!this.on) return;
    if (this.error) {
      if (key === 'CEC') { this.error = null; this.entry = null; this.x = this.ws ? this.itemNumber() : 0; return; }
      if (!(this.second && key === 'CPT') && key !== '2ND') return;
    }
    if (key === '2ND') { this.second = !this.second; return; }
    const second = this.second;
    this.second = false;
    try {
      if (this.pending === 'RESET') {
        if (key === 'ENTER') { this.reset(); this.tag = { label: 'RST', mark: null }; return; }
        this.pending = null;
        if (key === 'CEC') return;
      }
      if (second) this.shifted(key); else this.plain(key);
    } catch (e) {
      this.fail(e instanceof Error && /^Error \d/.test(e.message) ? e.message : 'Error 1');
    }
    if (!Number.isFinite(this.x) || Math.abs(this.x) >= 1e100) this.fail('Error 1');
  }

  pressAll(keys: Key[]) { for (const k of keys) this.press(k); return this; }

  private plain(key: Key) {
    if (this.pending === 'STO' || this.pending === 'RCL') {
      const p = this.pending;
      this.pending = null;
      if (/^[0-9]$/.test(key)) {
        const n = Number(key);
        if (p === 'STO') { this.mem[n] = this.cur(); this.done(); }
        else { this.x = this.mem[n]; this.entry = null; this.tag = null; this.lastWasOp = false; }
        return;
      }
    }
    if (/^[0-9]$/.test(key) || key === '.') return this.digit(key);
    switch (key) {
      case 'NEG': return this.negate();
      case 'RIGHT': return this.backspace();
      case 'CEC': return this.clearEntry();
      case 'ADD': case 'SUB': case 'MUL': case 'DIV': return this.binary(key);
      case 'POW': return this.binary(this.takeInv() ? 'ROOT' : 'POW');
      case '(': return this.open();
      case ')': return this.close();
      case 'EQ': return this.equals();
      case '%': return this.percent();
      case 'SQRT': return this.unary((v) => { if (v < 0) throw new Error('Error 2'); return Math.sqrt(v); });
      case 'SQ': return this.unary((v) => v * v);
      case 'RECIP': return this.unary((v) => { if (v === 0) throw new Error('Error 2'); return 1 / v; });
      case 'LN': return this.takeInv() ? this.unary(Math.exp) : this.unary((v) => { if (v <= 0) throw new Error('Error 2'); return Math.log(v); });
      case 'INV': this.inv = !this.inv; return;
      case 'STO': this.pending = 'STO'; return;
      case 'RCL': this.pending = 'RCL'; return;
      case 'CPT': return this.compute();
      case 'ENTER': return this.enter();
      case 'UP': return this.move(-1);
      case 'DOWN': return this.move(1);
      case 'N': case 'IY': case 'PV': case 'PMT': case 'FV': return this.tvmKey(key);
      case 'CF': return this.open_ws('CF');
      case 'NPV': return this.open_ws('NPV');
      case 'IRR': return this.open_ws('IRR');
    }
  }

  private shifted(key: Key) {
    switch (key) {
      case 'CPT': return this.quit();
      case 'ENTER': return this.setKey();
      case 'UP': return this.del();
      case 'DOWN': return this.ins();
      case 'N': this.settle(); this.x = this.cur() * this.py; this.entry = null; this.tag = null; this.done(); return;
      case 'IY': return this.open_ws('PY');
      case 'PV': return this.open_ws('AMORT');
      case 'PMT': return this.open_ws('BGN');
      case 'FV': this.tvm = { N: 0, IY: 0, PV: 0, PMT: 0, FV: 0 }; this.ws = null; this.clearAll(); this.x = 0; return;
      case '%': this.kFlag = true; return;
      case 'SQRT': return this.unary((v) => (this.dec === 9 ? v : Math.round(v * 10 ** this.dec) / 10 ** this.dec));
      case 'SQ': this.entry = null; this.x = Math.random(); this.tag = null; this.done(); return;
      case 'RECIP': return this.unary((v) => { if (v < 0 || v > 69 || v !== Math.floor(v)) throw new Error('Error 2'); return fact(v); });
      case 'DIV': return this.binary('NPR');
      case 'MUL': return this.binary('NCR');
      case 'INV': this.hyp = !this.hyp; return;
      case '(': return this.trig('sin');
      case ')': return this.trig('cos');
      case 'POW': return this.trig('tan');
      case 'LN': return this.unary(Math.exp);
      case '7': return this.open_ws('DATA');
      case '8': return this.open_ws('STAT');
      case '9': return this.open_ws('BOND');
      case '4': return this.open_ws('DEPR');
      case '5': return this.open_ws('DELTA');
      case '6': return this.open_ws('BRKEVN');
      case '1': return this.open_ws('DATE');
      case '2': return this.open_ws('ICONV');
      case '3': return this.open_ws('PROFIT');
      case '0': return this.open_ws('MEM');
      case '.': return this.open_ws('FORMAT');
      case 'EQ': this.x = this.ans; this.entry = null; this.tag = null; this.lastWasOp = false; return;
      case 'CEC': return this.clearWork();
      case 'NEG': this.pending = 'RESET'; return;
    }
  }

  // ---------------- power / reset ----------------
  private power() {
    this.on = !this.on;
    this.second = this.inv = this.hyp = this.cptPending = false;
    this.pending = null;
    this.error = null;
    this.clearAll();
    this.ws = null;
    this.x = 0;
  }

  /** 2ND RESET, ENTER: everything back to factory defaults. */
  reset() {
    const fresh = new BA2();
    Object.assign(this, fresh, { result: { ...fresh.result, seq: this.result.seq } });
  }

  private fail(msg: string) {
    this.error = msg;
    this.entry = null;
    this.clearAll();
    this.cptPending = false;
    this.pending = null;
  }

  // ---------------- number entry ----------------
  private digit(k: string) {
    if (this.entry === null) {
      this.entry = k === '.' ? '0.' : k;
      this.tag = null;
      this.lastWasOp = false;
      this.wsMark = null;
      return;
    }
    if (k === '.' && this.entry.includes('.')) return;
    if (this.entry.replace(/[-.]/g, '').length >= 10) return; // 10-digit display
    this.entry = this.entry === '0' && k !== '.' ? k : this.entry === '-0' && k !== '.' ? '-' + k : this.entry + k;
  }

  private negate() {
    if (this.entry !== null) this.entry = this.entry.startsWith('-') ? this.entry.slice(1) : '-' + this.entry;
    else { this.x = -this.x; this.tag = null; }
  }

  private backspace() {
    if (this.entry === null) return;
    const e = this.entry.slice(0, -1);
    this.entry = e === '' || e === '-' ? null : e;
    if (this.entry === null) this.x = 0;
  }

  private clearEntry() {
    if (this.entry !== null) { this.entry = null; this.x = this.ws && !this.ops.length ? this.itemNumber() : 0; return; }
    this.cptPending = false;
    this.inv = this.hyp = false;
    if (this.ws) { this.clearAll(); this.x = this.itemNumber(); return; }
    this.clearAll();
    this.konst = null;
    this.x = 0;
    this.tag = null;
  }

  private clearAll() {
    this.vals = [];
    this.ops = [];
    this.lastWasOp = false;
    this.kFlag = false;
    this.entry = null;
  }

  /** The value on the display, ending any number being typed. */
  cur(): number {
    if (this.entry !== null) {
      this.x = parseFloat(this.entry);
      this.entry = null;
    }
    return this.x;
  }

  private takeInv() { const v = this.inv; this.inv = false; return v; }

  private done(label = '') {
    this.result = { value: this.x, label, seq: this.result.seq + 1 };
  }

  // ---------------- arithmetic ----------------
  private apply(op: Op, a: number, b: number): number {
    switch (op) {
      case 'ADD': return a + b;
      case 'SUB': return a - b;
      case 'MUL': return a * b;
      case 'DIV': if (b === 0) throw new Error('Error 2'); return a / b;
      case 'POW': {
        const r = Math.pow(a, b);
        if (Number.isNaN(r)) throw new Error('Error 2');
        return r;
      }
      case 'ROOT': {
        if (b === 0) throw new Error('Error 2');
        if (a < 0) { // odd roots of negatives are real
          const n = 1 / b;
          if (Number.isInteger(b) && Math.abs(b) % 2 === 1) return -Math.pow(-a, n);
          throw new Error('Error 2');
        }
        return Math.pow(a, 1 / b);
      }
      case 'NPR': case 'NCR': {
        if (a < 0 || b < 0 || b > a || a !== Math.floor(a) || b !== Math.floor(b) || a > 69) throw new Error('Error 2');
        const p = fact(a) / fact(a - b);
        return op === 'NPR' ? p : p / fact(b);
      }
    }
  }

  private reduceTop() {
    const op = this.ops.pop() as Op;
    const b = this.vals.pop()!, a = this.vals.pop()!;
    this.vals.push(this.apply(op, a, b));
  }

  private binary(op: Op) {
    this.tag = null;
    if (this.lastWasOp && this.ops.length && this.ops[this.ops.length - 1] !== '(') {
      this.ops[this.ops.length - 1] = op; // a second operator replaces the first
      return;
    }
    this.vals.push(this.cur());
    while (this.ops.length) {
      const top = this.ops[this.ops.length - 1];
      if (top === '(') break;
      if (!this.aos || PREC[top] >= PREC[op]) this.reduceTop(); else break;
    }
    if (this.ops.length >= 15) throw new Error('Error 3');
    this.ops.push(op);
    this.x = this.vals[this.vals.length - 1];
    this.lastWasOp = true;
  }

  private open() {
    if (this.ops.length >= 15) throw new Error('Error 3');
    this.entry = null;
    this.ops.push('(');
    this.lastWasOp = true;
  }

  private close() {
    if (!this.ops.includes('(')) return;
    this.vals.push(this.cur());
    while (this.ops.length && this.ops[this.ops.length - 1] !== '(') this.reduceTop();
    this.ops.pop();
    this.x = this.vals.pop()!;
    this.lastWasOp = false;
  }

  /** Finishes any pending calculation (used by =, ENTER and the TVM keys). */
  private settle() {
    if (!this.ops.length) return;
    this.vals.push(this.cur());
    while (this.ops.length) {
      if (this.ops[this.ops.length - 1] === '(') { this.ops.pop(); continue; }
      this.reduceTop();
    }
    this.x = this.vals.pop()!;
    this.vals = [];
    this.lastWasOp = false;
  }

  private equals() {
    this.tag = null;
    if (!this.ops.length && this.konst) {
      this.x = this.apply(this.konst.op, this.cur(), this.konst.b);
    } else {
      if (this.kFlag) {
        const op = [...this.ops].reverse().find((o): o is Op => o !== '(');
        if (op) this.konst = { op, b: this.entry !== null ? parseFloat(this.entry) : this.x };
      }
      this.settle();
      this.cur();
    }
    this.kFlag = false;
    this.ans = this.x;
    this.done('=');
  }

  private unary(fn: (v: number) => number) {
    this.x = fn(this.cur());
    this.tag = null;
    this.lastWasOp = false;
    this.done();
  }

  private percent() {
    const top = this.ops[this.ops.length - 1];
    const v = this.cur();
    if ((top === 'ADD' || top === 'SUB') && this.vals.length) this.x = (this.vals[this.vals.length - 1] * v) / 100; // 200 + 5 % → 210
    else this.x = v / 100;
    this.lastWasOp = false;
  }

  private trig(fn: 'sin' | 'cos' | 'tan') {
    const inv = this.takeInv();
    const hyp = this.hyp;
    this.hyp = false;
    const toRad = (v: number) => (this.rad ? v : (v * Math.PI) / 180);
    const fromRad = (v: number) => (this.rad ? v : (v * 180) / Math.PI);
    this.unary((v) => {
      let r: number;
      if (hyp) r = inv ? { sin: Math.asinh, cos: Math.acosh, tan: Math.atanh }[fn](v) : { sin: Math.sinh, cos: Math.cosh, tan: Math.tanh }[fn](v);
      else if (inv) r = fromRad({ sin: Math.asin, cos: Math.acos, tan: Math.atan }[fn](v));
      else {
        r = { sin: Math.sin, cos: Math.cos, tan: Math.tan }[fn](toRad(v));
        if (Math.abs(r) < 1e-12) r = 0;
        if (fn === 'tan' && Math.abs(r) > 1e12) throw new Error('Error 2');
      }
      if (Number.isNaN(r)) throw new Error('Error 2');
      return r;
    });
  }

  // =====================================================================================
  // TVM keys
  // =====================================================================================

  /** Interest per period in percent, honouring P/Y and C/Y. */
  periodicRate() {
    return 100 * (Math.pow(1 + this.tvm.IY / (100 * this.cy), this.cy / this.py) - 1);
  }

  tvmSolve(k: TvmKey): number | null {
    const input = { ...this.tvm, IY: this.periodicRate(), begin: this.bgn, py: 1 };
    if (k === 'IY') {
      const { N, PV, PMT, FV } = this.tvm;
      if (N <= 0 || (PV === 0 && PMT === 0 && FV === 0)) return null;
      const r = solve('IY', input);
      if (r === null || !Number.isFinite(r)) return null;
      return 100 * this.cy * (Math.pow(1 + r / 100, this.py / this.cy) - 1);
    }
    const r = solve(k, input);
    return r === null || !Number.isFinite(r) ? null : r;
  }

  private tvmKey(k: TvmKey) {
    const label = k === 'IY' ? 'I/Y' : k;
    if (this.ws) { this.ws = null; }
    if (this.cptPending) {
      this.cptPending = false;
      const r = this.tvmSolve(k);
      if (r === null) throw new Error('Error 5');
      this.tvm[k] = r;
      this.x = r;
      this.entry = null;
      this.clearAll();
      this.tag = { label, mark: '*' };
      this.done(`${label} =`);
      return;
    }
    this.settle();
    this.tvm[k] = this.cur();
    this.x = this.tvm[k];
    this.tag = { label, mark: '=' };
  }

  private compute() {
    if (this.ws) {
      const it = this.items()[this.idx];
      if (it?.cpt) {
        this.settle();
        this.entry = null;
        const r = it.cpt();
        if (r === null || !Number.isFinite(r)) throw new Error('Error 5');
        this.x = typeof it.get() === 'number' ? (it.get() as number) : r;
        this.wsMark = '*';
        this.done(`${it.label} =`);
        return;
      }
    }
    this.cptPending = true;
  }

  // =====================================================================================
  // Worksheets
  // =====================================================================================

  private open_ws(id: WsId) {
    this.settle();
    this.clearAll();
    this.cptPending = false;
    this.tag = null;
    this.ws = id;
    this.idx = 0;
    this.wsMark = null;
    this.x = this.itemNumber();
  }

  private quit() {
    this.error = null;
    this.ws = null;
    this.clearAll();
    this.cptPending = false;
    this.pending = null;
    this.tag = null;
    this.konst = null;
    this.x = 0;
  }

  private itemNumber(): number {
    if (!this.ws) return this.x;
    const v = this.items()[this.idx]?.get();
    return typeof v === 'number' ? v : this.x;
  }

  private move(d: number) {
    if (!this.ws) return;
    const n = this.items().length;
    this.clearAll();
    this.cptPending = false;
    this.idx = (this.idx + d + n) % n;
    this.wsMark = null;
    this.x = this.itemNumber();
  }

  private enter() {
    if (!this.ws) { this.cur(); return; }
    const it = this.items()[this.idx];
    if (!it || !it.set || it.kind === 'out' || it.kind === 'set') return;
    this.settle();
    const v = this.cur();
    const err = it.set(v);
    if (err) throw new Error(err);
    this.wsMark = '=';
    this.x = this.itemNumber();
  }

  private setKey() {
    if (!this.ws) return;
    const it = this.items()[this.idx];
    if (it?.kind === 'set' && it.cycle) { it.cycle(); this.wsMark = null; this.x = this.itemNumber(); }
  }

  private del() {
    if (this.ws === 'CF' && this.idx > 0) {
      const j = Math.floor((this.idx - 1) / 2);
      if (j < this.flows.length) { this.flows.splice(j, 1); this.idx = 1 + 2 * Math.min(j, this.flows.length); this.x = this.itemNumber(); }
    } else if (this.ws === 'DATA') {
      const j = Math.floor(this.idx / 2);
      if (j < this.data.length) { this.data.splice(j, 1); this.idx = 2 * Math.min(j, this.data.length); this.x = this.itemNumber(); }
    }
  }

  private ins() {
    if (this.ws === 'CF' && this.idx > 0) {
      const j = Math.floor((this.idx - 1) / 2);
      if (j < this.flows.length && this.flows.length < 24) { this.flows.splice(j, 0, { c: 0, f: 1 }); this.idx = 1 + 2 * j; this.x = this.itemNumber(); }
    } else if (this.ws === 'DATA') {
      const j = Math.floor(this.idx / 2);
      if (j < this.data.length && this.data.length < 50) { this.data.splice(j, 0, { x: 0, y: 1 }); this.idx = 2 * j; this.x = this.itemNumber(); }
    }
  }

  private clearWork() {
    switch (this.ws) {
      case 'PY': this.py = this.cy = 1; break;
      case 'BGN': this.bgn = false; break;
      case 'AMORT': this.amort = { p1: 1, p2: 1 }; break;
      case 'CF': this.cf0 = 0; this.flows = []; break;
      case 'NPV': this.npvI = 0; this.npvVal = 0; break;
      case 'IRR': this.irrVal = 0; break;
      case 'DATA': this.data = []; break;
      case 'STAT': this.statXp = this.statYp = 0; break;
      case 'BOND': this.bond = new BA2().bond; break;
      case 'DEPR': this.depr = new BA2().depr; break;
      case 'DELTA': this.delta = { old: 0, nw: 0, pct: 0, pd: 1 }; break;
      case 'BRKEVN': this.brk = { fc: 0, vc: 0, p: 0, pft: 0, q: 0 }; break;
      case 'DATE': this.date = new BA2().date; break;
      case 'ICONV': this.iconv = { nom: 0, eff: 0, cy: 1 }; break;
      case 'PROFIT': this.profit = { cst: 0, sel: 0, mar: 0 }; break;
      case 'MEM': this.mem = Array(10).fill(0); break;
      case 'FORMAT': this.dec = 2; this.rad = this.euDate = this.euNum = this.aos = false; break;
      default: return;
    }
    this.idx = 0;
    this.clearAll();
    this.wsMark = null;
    this.x = this.itemNumber();
  }

  // ---------------- dates ----------------
  /** MM.DDYY (or DD.MMYY in EUR format) → day serial; years 50–99 are 1950s–1990s, 00–49 are 2000s. */
  parseDate(v: number): number | null {
    if (v < 0) return null;
    const s = v.toFixed(4);
    const [a, b] = s.split('.');
    const first = Number(a), second = Number(b.slice(0, 2)), yy = Number(b.slice(2, 4));
    const m = this.euDate ? second : first;
    const d = this.euDate ? first : second;
    const y = yy < 50 ? 2000 + yy : 1900 + yy;
    if (m < 1 || m > 12 || d < 1 || d > monthDays(y, m)) return null;
    return toSerial(y, m, d);
  }

  formatDate(n: number, weekday: boolean): string {
    const { y, m, d } = fromSerial(n);
    const p = (k: number) => String(k).padStart(2, '0');
    const core = this.euDate ? `${p(d)}-${p(m)}-${y}` : `${p(m)}-${p(d)}-${y}`;
    return weekday ? `${core} ${WEEK[new Date(n * DAY).getUTCDay()]}` : core;
  }

  private dateSetter(assign: (n: number) => void) {
    return (v: number) => { const n = this.parseDate(v); if (n === null) return 'Error 6'; assign(n); };
  }

  // ---------------- worksheet maths ----------------
  /** AMORT for payments P1..P2: balance after P2, principal and interest paid (interest rounded per period like the BA II Plus). */
  amortize(p1: number, p2: number) {
    const i = this.periodicRate() / 100;
    const pmt = this.tvm.PMT;
    const round = (v: number) => (this.dec === 9 ? v : Math.round(v * 10 ** this.dec) / 10 ** this.dec);
    let bal = this.tvm.PV;
    let prn = 0, int = 0;
    for (let k = 1; k <= p2; k++) {
      let interest: number;
      if (this.bgn) { interest = round((bal + pmt) * i); bal = bal + pmt + interest; }
      else { interest = round(bal * i); bal = bal + interest + pmt; }
      if (k >= p1) { int += -interest; prn += pmt + interest; }
    }
    return { bal, prn, int };
  }

  bondPrice(yldPct: number): number {
    const b = this.bond;
    const m = b.two ? 2 : 1;
    const step = 12 / m;
    if (b.rdt <= b.sdt) throw new Error('Error 4');
    const eom = fromSerial(b.rdt).d === monthDays(fromSerial(b.rdt).y, fromSerial(b.rdt).m);
    let next = b.rdt, n = 1;
    let prev = addMonths(b.rdt, -step, eom);
    while (prev > b.sdt) { next = prev; prev = addMonths(b.rdt, -step * ++n, eom); }
    const E = b.act ? next - prev : 360 / m;
    const A = b.act ? b.sdt - prev : days360(prev, b.sdt);
    const DSC = b.act ? next - b.sdt : E - A;
    const C = b.cpn / m;
    const y = yldPct / 100 / m;
    if (n === 1) return (b.rv + C) / (1 + (DSC / E) * y) - (A / E) * C;
    let p = b.rv / Math.pow(1 + y, n - 1 + DSC / E);
    for (let k = 1; k <= n; k++) p += C / Math.pow(1 + y, k - 1 + DSC / E);
    return p - (A / E) * C;
  }

  bondAccrued(): number {
    const b = this.bond;
    const m = b.two ? 2 : 1;
    const eom = fromSerial(b.rdt).d === monthDays(fromSerial(b.rdt).y, fromSerial(b.rdt).m);
    let prev = addMonths(b.rdt, -12 / m, eom), n = 1;
    while (prev > b.sdt) prev = addMonths(b.rdt, -(12 / m) * ++n, eom);
    const next = addMonths(prev, 12 / m, eom);
    const E = b.act ? next - prev : 360 / m;
    const A = b.act ? b.sdt - prev : days360(prev, b.sdt);
    return (b.cpn / m) * (A / E);
  }

  private bondYield(): number | null {
    const target = this.bond.pri;
    const f = (y: number) => this.bondPrice(y) - target;
    let lo = -0.99 * (this.bond.two ? 2 : 1) * 100 + 1e-6, hi = 1000;
    let flo = f(lo);
    if (flo * f(hi) > 0) return null;
    for (let k = 0; k < 200; k++) {
      const mid = (lo + hi) / 2, fm = f(mid);
      if (flo * fm <= 0) hi = mid; else { lo = mid; flo = fm; }
    }
    return (lo + hi) / 2;
  }

  /** DEPR for year YR: depreciation, remaining book value and remaining depreciable value. */
  depreciate() {
    const d = this.depr;
    const L = d.lif;
    const f = (13 - d.m01) / 12;
    const total = d.cst - d.sal;
    const method = DEPR_METHODS[d.method];
    let rbv = d.cst;
    let dep = 0;
    const syd = (L * (L + 1)) / 2;
    const sydYear = (k: number) => (k < 1 || k > Math.ceil(L) ? 0 : (total * Math.max(0, L - k + 1)) / syd);
    for (let y = 1; y <= d.yr; y++) {
      const room = Math.max(0, rbv - d.sal);
      let v = 0;
      if (method === 'SL') v = (total / L) * (y === 1 ? f : 1);
      else if (method === 'SYD') v = y === 1 ? f * sydYear(1) : f * sydYear(y) + (1 - f) * sydYear(y - 1);
      else {
        const rate = d.db / 100 / L;
        const db = rbv * rate * (y === 1 ? f : 1);
        if (method === 'DB') v = db;
        else {
          const elapsed = y === 1 ? 0 : f + (y - 2);
          const left = L - elapsed;
          const sl = left > 0 ? (room / left) * (y === 1 ? f : Math.min(1, left)) : room;
          v = Math.max(db, sl);
        }
      }
      dep = Math.min(room, Math.max(0, v));
      rbv -= dep;
    }
    return { dep, rbv, rdv: rbv - d.sal };
  }

  stats() {
    const mode = STAT_MODES[this.statMode];
    const oneVar = mode === '1-V';
    const tx = (v: number) => (mode === 'Ln' || mode === 'PWR' ? Math.log(v) : v);
    const ty = (v: number) => (mode === 'EXP' || mode === 'PWR' ? Math.log(v) : v);
    let n = 0, sx = 0, sxx = 0, sy = 0, syy = 0, sxy = 0;
    for (const p of this.data) {
      if (oneVar) { const w = p.y; n += w; sx += w * p.x; sxx += w * p.x * p.x; continue; }
      const X = tx(p.x), Y = ty(p.y);
      n += 1; sx += X; sxx += X * X; sy += Y; syy += Y * Y; sxy += X * Y;
    }
    const mx = n ? sx / n : 0, my = n ? sy / n : 0;
    const vx = sxx - n * mx * mx, vy = syy - n * my * my;
    const b = n * sxx - sx * sx ? (n * sxy - sx * sy) / (n * sxx - sx * sx) : 0;
    const a0 = my - b * mx;
    const a = mode === 'EXP' || mode === 'PWR' ? Math.exp(a0) : a0;
    const rden = Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy));
    return {
      n, mx, my, sx, sxx, sy, syy, sxy, a, b,
      Sx: n > 1 ? Math.sqrt(vx / (n - 1)) : 0, ox: n ? Math.sqrt(vx / n) : 0,
      Sy: n > 1 ? Math.sqrt(vy / (n - 1)) : 0, oy: n ? Math.sqrt(vy / n) : 0,
      r: rden ? (n * sxy - sx * sy) / rden : 0,
      predict: (X: number) => (mode === 'LIN' ? a + b * X : mode === 'Ln' ? a + b * Math.log(X) : mode === 'EXP' ? a * Math.exp(b * X) : a * Math.pow(X, b)),
      inverse: (Y: number) => (mode === 'LIN' ? (Y - a) / b : mode === 'Ln' ? Math.exp((Y - a) / b) : mode === 'EXP' ? Math.log(Y / a) / b : Math.pow(Y / a, 1 / b)),
    };
  }

  // ---------------- worksheet definitions ----------------
  items(): Item[] {
    const num = (label: string, get: () => number, set: (v: number) => string | void, cpt?: () => number | null): Item =>
      ({ label, kind: cpt ? 'calc' : 'in', get, set, cpt });
    const out = (label: string, get: () => number, cpt?: () => number | null): Item => ({ label, kind: 'out', get, cpt });
    const toggle = (labels: string[], get: () => number, put: (k: number) => void): Item =>
      ({ label: '', kind: 'set', get: () => labels[get()], cycle: () => put((get() + 1) % labels.length) });

    switch (this.ws) {
      case 'PY':
        return [
          num('P/Y', () => this.py, (v) => { if (v <= 0) return 'Error 2'; this.py = v; this.cy = v; }),
          num('C/Y', () => this.cy, (v) => { if (v <= 0) return 'Error 2'; this.cy = v; }),
        ];
      case 'BGN':
        return [toggle(['END', 'BGN'], () => (this.bgn ? 1 : 0), (k) => { this.bgn = k === 1; })];
      case 'AMORT': {
        const a = () => this.amortize(this.amort.p1, this.amort.p2);
        return [
          { ...num('P1', () => this.amort.p1, (v) => { if (v < 1 || v !== Math.floor(v) || v > 9999) return 'Error 2'; this.amort.p1 = v; if (this.amort.p2 < v) this.amort.p2 = v; }),
            cpt: () => { const span = this.amort.p2 - this.amort.p1 + 1; this.amort.p1 += span; this.amort.p2 += span; return this.amort.p1; } },
          num('P2', () => this.amort.p2, (v) => { if (v < this.amort.p1 || v !== Math.floor(v) || v > 9999) return 'Error 2'; this.amort.p2 = v; }),
          out('BAL', () => a().bal),
          out('PRN', () => a().prn),
          out('INT', () => a().int),
        ];
      }
      case 'CF': {
        const list: Item[] = [num('CF0', () => this.cf0, (v) => { this.cf0 = v; })];
        const n = Math.min(this.flows.length + 1, 24);
        for (let j = 0; j < n; j++) {
          const id = String(j + 1).padStart(2, '0');
          list.push(num(`C${id}`, () => this.flows[j]?.c ?? 0, (v) => { if (this.flows[j]) this.flows[j].c = v; else this.flows.push({ c: v, f: 1 }); }));
          list.push(num(`F${id}`, () => this.flows[j]?.f ?? 1, (v) => {
            if (v < 1 || v > 9999 || v !== Math.floor(v)) return 'Error 2';
            if (this.flows[j]) this.flows[j].f = v; else this.flows.push({ c: 0, f: v });
          }));
        }
        return list;
      }
      case 'NPV':
        return [
          num('I', () => this.npvI, (v) => { this.npvI = v; }),
          out('NPV', () => this.npvVal, () => { this.npvVal = npv(this.npvI, this.cf0, this.flows.map((f) => ({ amount: f.c, count: f.f }))); return this.npvVal; }),
        ];
      case 'IRR':
        return [out('IRR', () => this.irrVal, () => {
          const r = irr(this.cf0, this.flows.map((f) => ({ amount: f.c, count: f.f })));
          if (r === null) return null;
          this.irrVal = r;
          return r;
        })];
      case 'DATA': {
        const list: Item[] = [];
        const n = Math.min(this.data.length + 1, 50);
        for (let j = 0; j < n; j++) {
          const id = String(j + 1).padStart(2, '0');
          list.push(num(`X${id}`, () => this.data[j]?.x ?? 0, (v) => { if (this.data[j]) this.data[j].x = v; else this.data.push({ x: v, y: 1 }); }));
          list.push(num(`Y${id}`, () => this.data[j]?.y ?? 1, (v) => { if (this.data[j]) this.data[j].y = v; else this.data.push({ x: 0, y: v }); }));
        }
        return list;
      }
      case 'STAT': {
        const s = () => this.stats();
        const one = STAT_MODES[this.statMode] === '1-V';
        const list: Item[] = [
          toggle(STAT_MODES as unknown as string[], () => this.statMode, (k) => { this.statMode = k; }),
          out('n', () => s().n), out('x̄', () => s().mx), out('Sx', () => s().Sx), out('σx', () => s().ox),
        ];
        if (!one) {
          list.push(out('ȳ', () => s().my), out('Sy', () => s().Sy), out('σy', () => s().oy), out('a', () => s().a), out('b', () => s().b), out('r', () => s().r));
          list.push(num("X'", () => this.statXp, (v) => { this.statXp = v; }, () => { this.statXp = s().inverse(this.statYp); return this.statXp; }));
          list.push(num("Y'", () => this.statYp, (v) => { this.statYp = v; }, () => { this.statYp = s().predict(this.statXp); return this.statYp; }));
        }
        list.push(out('Σx', () => s().sx), out('Σx²', () => s().sxx));
        if (!one) list.push(out('Σy', () => s().sy), out('Σy²', () => s().syy), out('Σxy', () => s().sxy));
        return list;
      }
      case 'BOND': {
        const b = this.bond;
        return [
          { ...num('SDT', () => b.sdt, this.dateSetter((n) => { b.sdt = n; })), date: true },
          num('CPN', () => b.cpn, (v) => { if (v < 0) return 'Error 2'; b.cpn = v; }),
          { ...num('RDT', () => b.rdt, this.dateSetter((n) => { b.rdt = n; })), date: true },
          num('RV', () => b.rv, (v) => { if (v <= 0) return 'Error 2'; b.rv = v; }),
          toggle(['ACT', '360'], () => (b.act ? 0 : 1), (k) => { b.act = k === 0; }),
          toggle(['2/Y', '1/Y'], () => (b.two ? 0 : 1), (k) => { b.two = k === 0; }),
          num('YLD', () => b.yld, (v) => { b.yld = v; }, () => { const y = this.bondYield(); if (y === null) return null; b.yld = y; return y; }),
          num('PRI', () => b.pri, (v) => { b.pri = v; }, () => { b.pri = this.bondPrice(b.yld); return b.pri; }),
          out('AI', () => this.bondAccrued()),
        ];
      }
      case 'DEPR': {
        const d = this.depr;
        const r = () => this.depreciate();
        const list: Item[] = [toggle(DEPR_METHODS as unknown as string[], () => d.method, (k) => { d.method = k; })];
        if (DEPR_METHODS[d.method] === 'DB' || DEPR_METHODS[d.method] === 'DBX') list.push(num('DB', () => d.db, (v) => { if (v <= 0) return 'Error 2'; d.db = v; }));
        list.push(
          num('LIF', () => d.lif, (v) => { if (v <= 0) return 'Error 2'; d.lif = v; }),
          num('M01', () => d.m01, (v) => { if (v < 1 || v >= 13) return 'Error 2'; d.m01 = v; }),
          { ...num('YR', () => d.yr, (v) => { if (v < 1 || v !== Math.floor(v)) return 'Error 2'; d.yr = v; }), cpt: () => ++d.yr },
          num('CST', () => d.cst, (v) => { d.cst = v; }),
          num('SAL', () => d.sal, (v) => { d.sal = v; }),
          out('DEP', () => r().dep), out('RBV', () => r().rbv), out('RDV', () => r().rdv),
        );
        return list;
      }
      case 'DELTA': {
        const t = this.delta;
        return [
          num('OLD', () => t.old, (v) => { t.old = v; }, () => { t.old = t.nw / Math.pow(1 + t.pct / 100, t.pd); return t.old; }),
          num('NEW', () => t.nw, (v) => { t.nw = v; }, () => { t.nw = t.old * Math.pow(1 + t.pct / 100, t.pd); return t.nw; }),
          num('%CH', () => t.pct, (v) => { t.pct = v; }, () => { if (!t.old || t.nw / t.old <= 0) return null; t.pct = 100 * (Math.pow(t.nw / t.old, 1 / t.pd) - 1); return t.pct; }),
          num('#PD', () => t.pd, (v) => { t.pd = v; }, () => { if (!t.old || t.nw / t.old <= 0 || t.pct <= -100 || !t.pct) return null; t.pd = Math.log(t.nw / t.old) / Math.log(1 + t.pct / 100); return t.pd; }),
        ];
      }
      case 'BRKEVN': {
        const k = this.brk;
        return [
          num('FC', () => k.fc, (v) => { k.fc = v; }, () => { k.fc = k.p * k.q - k.vc * k.q - k.pft; return k.fc; }),
          num('VC', () => k.vc, (v) => { k.vc = v; }, () => { if (!k.q) return null; k.vc = (k.p * k.q - k.fc - k.pft) / k.q; return k.vc; }),
          num('P', () => k.p, (v) => { k.p = v; }, () => { if (!k.q) return null; k.p = (k.fc + k.pft) / k.q + k.vc; return k.p; }),
          num('PFT', () => k.pft, (v) => { k.pft = v; }, () => { k.pft = k.p * k.q - (k.fc + k.vc * k.q); return k.pft; }),
          num('Q', () => k.q, (v) => { k.q = v; }, () => { if (k.p === k.vc) return null; k.q = (k.fc + k.pft) / (k.p - k.vc); return k.q; }),
        ];
      }
      case 'DATE': {
        const t = this.date;
        const between = () => (t.act ? t.dt2 - t.dt1 : days360(t.dt1, t.dt2));
        return [
          { ...num('DT1', () => t.dt1, this.dateSetter((n) => { t.dt1 = n; }), () => { if (!t.act) return null; t.dt1 = t.dt2 - t.dbd; return t.dt1; }), date: true },
          { ...num('DT2', () => t.dt2, this.dateSetter((n) => { t.dt2 = n; }), () => { if (!t.act) return null; t.dt2 = t.dt1 + t.dbd; return t.dt2; }), date: true },
          num('DBD', () => t.dbd, (v) => { t.dbd = v; }, () => { t.dbd = between(); return t.dbd; }),
          toggle(['ACT', '360'], () => (t.act ? 0 : 1), (k) => { t.act = k === 0; }),
        ];
      }
      case 'ICONV': {
        const c = this.iconv;
        return [
          num('NOM', () => c.nom, (v) => { c.nom = v; }, () => { c.nom = 100 * c.cy * (Math.pow(1 + c.eff / 100, 1 / c.cy) - 1); return c.nom; }),
          num('EFF', () => c.eff, (v) => { c.eff = v; }, () => { c.eff = 100 * (Math.pow(1 + c.nom / (100 * c.cy), c.cy) - 1); return c.eff; }),
          num('C/Y', () => c.cy, (v) => { if (v <= 0) return 'Error 2'; c.cy = v; }),
        ];
      }
      case 'PROFIT': {
        const p = this.profit;
        return [
          num('CST', () => p.cst, (v) => { p.cst = v; }, () => { p.cst = p.sel * (1 - p.mar / 100); return p.cst; }),
          num('SEL', () => p.sel, (v) => { p.sel = v; }, () => { if (p.mar >= 100) return null; p.sel = p.cst / (1 - p.mar / 100); return p.sel; }),
          num('MAR', () => p.mar, (v) => { p.mar = v; }, () => { if (!p.sel) return null; p.mar = (100 * (p.sel - p.cst)) / p.sel; return p.mar; }),
        ];
      }
      case 'MEM':
        return this.mem.map((_, k) => num(`M${k}`, () => this.mem[k], (v) => { this.mem[k] = v; }));
      case 'FORMAT':
        return [
          num('DEC', () => this.dec, (v) => { if (v < 0 || v > 9 || v !== Math.floor(v)) return 'Error 2'; this.dec = v; }),
          toggle(['DEG', 'RAD'], () => (this.rad ? 1 : 0), (k) => { this.rad = k === 1; }),
          toggle(['US', 'EUR'], () => (this.euDate ? 1 : 0), (k) => { this.euDate = k === 1; }),
          toggle(['US', 'EUR'], () => (this.euNum ? 1 : 0), (k) => { this.euNum = k === 1; }),
          toggle(['Chn', 'AOS'], () => (this.aos ? 1 : 0), (k) => { this.aos = k === 1; }),
        ];
      default:
        return [];
    }
  }

  // =====================================================================================
  // Display
  // =====================================================================================

  /** Formats a number the way the BA II Plus shows it: DEC places (9 = floating), 10 digits, separators. */
  format(v: number): string {
    if (!Number.isFinite(v)) return 'Error 1';
    const av = Math.abs(v);
    let s: string;
    if (av >= 9999999999.5 || (this.dec === 9 && av !== 0 && av < 1e-9)) {
      const [m, e] = v.toExponential(6).split('e');
      s = `${m.replace(/\.?0+$/, '')}E${Number(e)}`;
    } else if (this.dec === 9) {
      s = String(parseFloat(v.toPrecision(10)));
      if (s.includes('e')) s = v.toFixed(9).replace(/0+$/, '');
    } else {
      const intDigits = Math.max(1, Math.floor(Math.log10(Math.max(av, 1))) + 1);
      s = v.toFixed(Math.max(0, Math.min(this.dec, 10 - intDigits)));
      if (/^-0(\.0*)?$/.test(s)) s = s.slice(1);
    }
    return this.group(s);
  }

  private group(s: string) {
    if (s.includes('E')) return this.euNum ? s.replace('.', ',') : s;
    const neg = s.startsWith('-');
    const [i, f] = (neg ? s.slice(1) : s).split('.');
    const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, this.euNum ? '.' : ',');
    return (neg ? '-' : '') + g + (f !== undefined ? (this.euNum ? ',' : '.') + f : '');
  }

  display(): Display {
    const items = this.ws ? this.items() : [];
    const it = this.ws ? items[this.idx] : undefined;
    const ind = {
      second: this.second, inv: this.inv, hyp: this.hyp, compute: this.cptPending,
      enter: !!it && (it.kind === 'in' || it.kind === 'calc'), set: it?.kind === 'set',
      up: items.length > 1, down: items.length > 1,
      del: this.ws === 'CF' || this.ws === 'DATA', ins: this.ws === 'CF' || this.ws === 'DATA',
      bgn: this.bgn, rad: this.rad,
    };
    if (!this.on) return { text: '', label: null, mark: null, ind: { ...ind, bgn: false, rad: false, up: false, down: false, del: false, ins: false, enter: false, set: false } };
    if (this.error) return { text: this.error, label: null, mark: null, ind };
    if (this.pending === 'RESET') return { text: 'RST ?', label: null, mark: null, ind: { ...ind, enter: true } };
    const typing = this.entry !== null ? this.group(this.entry) : null;
    if (it && !this.ops.length) {
      const v = it.get();
      if (typing !== null) return { text: typing, label: it.label, mark: null, ind };
      if (typeof v === 'string') return { text: v, label: null, mark: null, ind };
      const text = it.date ? this.formatDate(v, this.ws === 'DATE' && this.date.act) : this.format(v);
      return { text, label: it.label, mark: it.kind === 'out' ? '*' : this.wsMark, ind };
    }
    if (typing !== null) return { text: typing, label: null, mark: null, ind };
    if (this.tag) return { text: this.format(this.x), label: this.tag.label === 'RST' ? 'RST' : this.tag.label, mark: this.tag.mark, ind };
    return { text: this.format(this.x), label: null, mark: null, ind };
  }
}

export const STAT_MODES = ['LIN', 'Ln', 'EXP', 'PWR', '1-V'] as const;
export const DEPR_METHODS = ['SL', 'SYD', 'DB', 'DBX'] as const;

/** Keyboard shortcuts for the emulator (physical keyboard). */
export const KEYBOARD: Record<string, Key> = {
  '0': '0', '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
  '.': '.', ',': '.', '+': 'ADD', '-': 'SUB', '*': 'MUL', 'x': 'MUL', '/': 'DIV', '^': 'POW', '(': '(', ')': ')',
  '=': 'EQ', Enter: 'EQ', Backspace: 'RIGHT', Delete: 'CEC', '%': '%', ArrowUp: 'UP', ArrowDown: 'DOWN',
};
