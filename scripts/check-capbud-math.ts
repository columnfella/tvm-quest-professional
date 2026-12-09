// Checks lessons/capbud/math.ts against the Ch. 8 and Ch. 9 slides, the homework and the textbook's solutions.
// Run: npm run test:math
import { afterTaxDebt, annuityPV, capm, costNewEquity, costPreferred, crossover, discountedPayback, irr, irrs, npv, payback, pi, piTextbook, signChanges, wacc, weights, ytm } from '../lessons/capbud/math.ts';

let fails = 0;
const near = (got: number | null, want: number, tol: number, msg: string) => {
  const ok = got !== null && Math.abs(got - want) <= tol;
  if (!ok) { fails++; console.error(`FAIL ${msg}: got ${got}, want ${want}`); } else console.log(`ok   ${msg} (${Number(got.toFixed(4))})`);
};
const is = (cond: boolean, msg: string) => { if (!cond) { fails++; console.error('FAIL', msg); } else console.log('ok  ', msg); };

// ----- Ch. 8 slides -----
near(npv([-1100, 500, 1000], 0.1), 181, 0.1, 'slide 13: NPV of −1,100 / 500 / 1,000 at 10%');
near(annuityPV(60000, 0.15, 8) + 20000 / 1.15 ** 8, 275777, 1, 'slide 20: PV of the fertiliser business');
near(npv([-300000, ...Array(7).fill(60000), 80000], 0.15), -24223, 1, 'slide 20: its NPV');
const ex = [-165000, 63120, 70800, 91080];
near(payback(ex), 2.34, 0.005, 'slide 29: payback');
near(discountedPayback(ex, 0.12), 2.8, 0.011, 'slide 34: discounted payback at 12%');
near(irr(ex), 0.1613, 0.0001, 'slide 38: IRR');
const nc = [-90000, 132000, 100000, -150000];
near(npv(nc, 0.15), 1769.54, 0.01, 'slide 44: NPV of the non-conventional project at 15%');
is(signChanges(nc) === 2 && irrs(nc).length === 2, 'slide 45: two sign changes, two IRRs');
near(irrs(nc)[0], 0.1011, 0.0001, 'slide 45: IRR 1');
near(irrs(nc)[1], 0.4266, 0.0001, 'slide 45: IRR 2');
is(irr(nc) === null, 'irr() refuses to pick one when there are several');
const A = [-500, 325, 325], B = [-400, 325, 200];
near(irr(A), 0.1943, 0.0001, 'slide 47: IRR A');
near(irr(B), 0.2217, 0.0001, 'slide 47: IRR B');
near(npv(A, 0.1), 64.05, 0.01, 'slide 47: NPV A');
near(npv(B, 0.1), 60.74, 0.01, 'slide 47: NPV B');
near(crossover(A, B), 0.118, 0.001, 'slide 49: crossover rate');

// ----- Ch. 8 homework (textbook solutions) -----
const hA = [-200, 80, 80, 80, 80], hB = [-200, 100, 100, 100];
near(npv(hA, 0.11), 48.2, 0.01, 'HW 1: NPV A at 11%');
near(npv(hB, 0.11), 44.37, 0.01, 'HW 1: NPV B at 11%');
near(npv(hA, 0.16), 23.86, 0.01, 'HW 3: NPV A at 16%');
near(npv(hB, 0.16), 24.59, 0.01, 'HW 3: NPV B at 16%');
near(irr(hA), 0.2186, 0.0001, 'HW 4: IRR A');
near(irr(hB), 0.2338, 0.0001, 'HW 4: IRR B');
near(piTextbook(hA, 0.11), 0.241, 0.0005, 'HW 6: textbook PI A (NPV ÷ cost)');
near(piTextbook(hB, 0.11), 0.2219, 0.0005, 'HW 6: textbook PI B');
near(pi(hA, 0.11), 1.241, 0.0005, 'HW 6: slides PI A (PV ÷ cost)');
near(payback(hA), 2.5, 1e-9, 'HW 8: payback A');
near(payback(hB), 2, 1e-9, 'HW 8: payback B');
const p13 = [-6750, 4500, 18000];
near(npv(p13, 0), 15750, 1e-6, 'HW 13: NPV at 0%');
near(npv(p13, 0.5), 4250, 1e-6, 'HW 13: NPV at 50%');
near(npv(p13, 1), 0, 1e-6, 'HW 13: NPV at 100%');
near(irr(p13), 1, 1e-6, 'HW 13: IRR');

// ----- Ch. 9 slides -----
near(ytm(938.55, 90, 1000, 10), 0.1, 0.0001, 'slide 14: before-tax cost of debt (YTM)');
near(afterTaxDebt(0.1, 0.4), 0.06, 1e-12, 'slide 14: after-tax cost of debt');
near(costPreferred(5, 42), 0.119, 0.0001, 'slide 16: cost of preferred');
near(costNewEquity(3 * 1.1, 60, 0.12, 0.1), 0.1625, 1e-9, 'slide 20: cost of new common stock');
near(capm(0.05, 1.2, 0.13), 0.146, 1e-12, 'slide 35: CAPM');
near(wacc(0.4, 0.1, 0.4, 0.1, 0.119, 0.5, 0.15), 0.1109, 0.0001, 'slide 43: WACC with retained earnings');
near(wacc(0.4, 0.1, 0.4, 0.1, 0.119, 0.5, 0.1625), 0.1172, 0.0001, 'slide 43: WACC with new stock');
// comprehensive problem 1
const kd = ytm(1100, 60, 1000, 8);
near(kd, 0.0448, 0.0001, 'slide 46: cost of debt');
near(afterTaxDebt(kd, 0.4), 0.0269, 0.0001, 'slide 46: after-tax cost of debt');
const [wd, wp, we] = weights([10000 * 1100, 100000 * 30, 500000 * 25]);
near(wd, 0.4151, 0.0001, 'slide 46: weight of debt');
near(wp, 0.1132, 0.0001, 'slide 46: weight of preferred');
near(we, 0.4717, 0.0001, 'slide 46: weight of equity');
near(wacc(wd, kd, 0.4, wp, 3 / 30, we, capm(0.04, 1.5, 0.12)), 0.0979, 0.0001, 'slide 46: WACC');

if (fails) { console.error(`${fails} capital budgeting check(s) failed`); process.exit(1); }
console.log('capital budgeting & cost of capital maths OK');
