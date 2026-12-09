// Capital budgeting (Ch. 8) and cost of capital (Ch. 9) maths for the lessons, visuals and answer keys.
// Cash flows are arrays indexed by year: cf[0] is today (usually negative). Rates are decimals (0.1 = 10%).
// Functions return null when a figure doesn't exist (no IRR, never pays back) so the UI can explain why.
// Checked against the slides, the homework and the textbook's solutions in scripts/check-capbud-math.ts.

/** Present value of each cash flow. */
export const pvs = (cf: number[], r: number) => cf.map((c, t) => c / (1 + r) ** t);

/** Net present value: every cash flow discounted to today, including the initial outlay cf[0]. */
export const npv = (cf: number[], r: number) => pvs(cf, r).reduce((a, b) => a + b, 0);

/** Present value of an annuity of `pmt` for `n` years. */
export const annuityPV = (pmt: number, r: number, n: number) => (r === 0 ? pmt * n : (pmt * (1 - (1 + r) ** -n)) / r);

/** Every internal rate of return between −99% and 1000%: the rates where NPV crosses zero (found by scanning, then bisection). */
export function irrs(cf: number[]): number[] {
  const out: number[] = [];
  const f = (r: number) => npv(cf, r);
  let a = -0.99, fa = f(a);
  for (let i = 1; i <= 4000; i++) {
    const b = -0.99 + (i * 10.99) / 4000;
    const fb = f(b);
    if (fa === 0) out.push(a);
    else if (fa * fb < 0) {
      let lo = a, hi = b, flo = fa;
      for (let k = 0; k < 80; k++) {
        const mid = (lo + hi) / 2, fm = f(mid);
        if (flo * fm <= 0) hi = mid; else { lo = mid; flo = fm; }
      }
      out.push((lo + hi) / 2);
    }
    a = b; fa = fb;
  }
  return out.filter((x, i) => i === 0 || Math.abs(x - out[i - 1]) > 1e-6);
}

/** The IRR when there is exactly one (conventional cash flows); null when there are none or several. */
export const irr = (cf: number[]) => { const all = irrs(cf); return all.length === 1 ? all[0] : null; };

/** How many sign changes the cash flows have: more than one means there may be several IRRs. */
export const signChanges = (cf: number[]) => cf.filter((c) => c !== 0).reduce((n, c, i, a) => (i && Math.sign(c) !== Math.sign(a[i - 1]) ? n + 1 : n), 0);

/** Years until the running total of `flows` (cf or discounted cf) turns non-negative; fractional within the year. */
function recover(flows: number[]): number | null {
  let cum = flows[0];
  if (cum >= 0) return 0;
  for (let t = 1; t < flows.length; t++) {
    const next = cum + flows[t];
    if (next >= 0) return t - 1 + -cum / flows[t];
    cum = next;
  }
  return null;
}
/** Payback period: years until the cash flows recover the initial cost (no discounting). */
export const payback = (cf: number[]) => recover(cf);
/** Discounted payback: the same, with each cash flow discounted to today first. */
export const discountedPayback = (cf: number[], r: number) => recover(pvs(cf, r));

/** Profitability index as in the slides: PV of future cash flows ÷ initial investment (accept if > 1). */
export const pi = (cf: number[], r: number) => (npv(cf, r) - cf[0]) / -cf[0];
/** The textbook's version: NPV ÷ initial investment (accept if > 0). Always the slides' PI − 1. */
export const piTextbook = (cf: number[], r: number) => npv(cf, r) / -cf[0];

/** Crossover rate of two projects: the IRR of the difference in their cash flows (A − B). */
export function crossover(a: number[], b: number[]): number | null {
  const n = Math.max(a.length, b.length);
  const d = Array.from({ length: n }, (_, t) => (a[t] ?? 0) - (b[t] ?? 0));
  const all = irrs(d).filter((x) => x > 0);
  return all.length ? all[0] : null;
}

// ---------- Ch. 9: cost of capital ----------

/** Bond price for a yield (annual coupons). */
export const bondPrice = (coupon: number, face: number, n: number, y: number) => annuityPV(coupon, y, n) + face / (1 + y) ** n;
/** Yield to maturity = the before-tax cost of debt, from the bond's price. */
export function ytm(price: number, coupon: number, face: number, n: number): number {
  let lo = -0.5, hi = 2;
  for (let k = 0; k < 200; k++) { const mid = (lo + hi) / 2; if (bondPrice(coupon, face, n, mid) > price) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
/** After-tax cost of debt: interest is tax-deductible. */
export const afterTaxDebt = (kd: number, tax: number) => kd * (1 - tax);
/** Cost of preferred stock: dividend ÷ net price received (after flotation costs). No tax adjustment. */
export const costPreferred = (div: number, netPrice: number) => div / netPrice;
/** Cost of common equity from the constant-growth model (retained earnings): D1/P0 + g. */
export const costEquityDDM = (d1: number, price: number, g: number) => d1 / price + g;
/** Cost of new common stock: the same, with the price net of flotation costs (`flotation` as a share of price). */
export const costNewEquity = (d1: number, price: number, flotation: number, g: number) => d1 / (price * (1 - flotation)) + g;
/** Cost of common equity from CAPM: kRF + β(kM − kRF). */
export const capm = (krf: number, beta: number, km: number) => krf + beta * (km - krf);

/** Capital-structure weights from the amounts (market or book values) of each source. */
export function weights(amounts: number[]): number[] {
  const total = amounts.reduce((a, b) => a + b, 0);
  return amounts.map((x) => x / total);
}
/** Weighted average cost of capital: debt at its after-tax cost, preferred and equity as they are. */
export const wacc = (wd: number, kd: number, tax: number, wp: number, kp: number, we: number, ke: number) => wd * kd * (1 - tax) + wp * kp + we * ke;

// ---------- formatting ----------
export const money = (x: number, dp = 2) => `${x < 0 ? '−' : ''}$${Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
export const pct = (x: number, dp = 1) => `${(x * 100).toFixed(dp).replace('-', '−')}%`;
export const yrs = (x: number | null, dp = 2) => (x === null ? 'never' : `${x.toFixed(dp)} years`);
