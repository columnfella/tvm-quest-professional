'use client';
// Interactive visuals shared by the Ch. 8 (capital budgeting) and Ch. 9 (cost of capital) lessons.
import { useState } from 'react';
import { Presets, Seg, Slider, Stat, SvgBar, Viz, scale } from '@/components/learn/kit';
import { capm, crossover, discountedPayback, irrs, money, npv, payback, pct, pvs, yrs } from './math';

type Preset = { label: string; cf: number[]; r?: number };

// ---------------------------------------------------------------------------------------------------
/** Cash flows as bars, each with its present value beside it; the NPV is their sum. */
export function CashFlowViz({ title = 'Discount every cash flow to today', presets, r0 = 0.1, caption }: { title?: string; presets: Preset[]; r0?: number; caption?: string }) {
  const [i, setI] = useState(0);
  const [r, setR] = useState(presets[0].r ?? r0);
  const cf = presets[i].cf;
  const pv = pvs(cf, r);
  const v = npv(cf, r);
  const W = 640, H = 240, L = 54, B = 30, T = 16;
  const x = scale(-0.6, cf.length - 0.4, L, W - 8);
  const ext = Math.max(...cf.map(Math.abs)) * 1.15;
  const yv = scale(-ext, ext, H - B, T);
  const zero = yv(0);
  const bw = Math.min(26, 220 / cf.length);
  return (
    <Viz title={title} tryThis={['Raise the rate: every bar after year 0 shrinks, and later ones shrink the most.', 'Find the rate where NPV hits $0: that rate is the IRR.']}
      caption={caption ?? `NPV = sum of the present values = ${money(v)} at ${pct(r)}: ${v >= 0 ? 'the project adds value, accept it' : 'it destroys value, reject it'}.`}>
      {presets.length > 1 && <Presets items={presets.map((p, k) => ({ label: p.label, onClick: () => { setI(k); if (p.r !== undefined) setR(p.r); }, active: k === i }))} />}
      <div className="controls">
        <Slider label="Required return r" value={r} min={0} max={0.3} step={0.005} onChange={setR} format={(v2) => pct(v2)} />
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cash flows and their present values">
        <line className="axis" x1={L} x2={W - 4} y1={zero} y2={zero} />
        {cf.map((c, t) => (
          <g key={t}>
            <SvgBar x={x(t) - bw - 1} width={bw} base={zero} top={yv(c)} fill={c >= 0 ? 'color-mix(in srgb, var(--green) 35%, transparent)' : 'color-mix(in srgb, var(--red) 35%, transparent)'} label={`Year ${t} cash flow ${money(c, 0)}`} />
            <SvgBar x={x(t) + 1} width={bw} base={zero} top={yv(pv[t])} fill={pv[t] >= 0 ? 'var(--green)' : 'var(--red)'} label={`Year ${t} present value ${money(pv[t], 0)}`} />
            <text x={x(t)} y={H - 10} textAnchor="middle">Year {t}</text>
            <text className="lbl" x={x(t)} y={c >= 0 ? yv(Math.max(c, pv[t])) - 6 : yv(Math.min(c, pv[t])) + 14} textAnchor="middle" style={{ fontSize: 10 }}>{money(pv[t], 0)}</text>
          </g>
        ))}
      </svg>
      <div className="legend"><span><i style={{ background: 'color-mix(in srgb, var(--green) 35%, transparent)' }} />Cash flow</span><span><i style={{ background: 'var(--green)' }} />Its value today (PV)</span></div>
      <div className="readouts">
        <Stat label="Sum of cash flows" value={money(cf.reduce((a, b) => a + b, 0), 0)} sub="ignores timing" />
        <Stat label="NPV at r" value={money(v)} tone={v >= 0 ? 'green' : 'red'} />
        <Stat label="Decision" value={v >= 0 ? 'Accept' : 'Reject'} tone={v >= 0 ? 'green' : 'red'} />
      </div>
    </Viz>
  );
}

// ---------------------------------------------------------------------------------------------------
/** Cumulative cash flow, plain or discounted, crossing zero at the payback period. */
export function PaybackViz({ presets, discountable = true }: { presets: Preset[]; discountable?: boolean }) {
  const [i, setI] = useState(0);
  const [mode, setMode] = useState<'plain' | 'disc'>('plain');
  const [r, setR] = useState(presets[0].r ?? 0.12);
  const cf = presets[i].cf;
  const flows = mode === 'disc' ? pvs(cf, r) : cf;
  const cum = flows.reduce<number[]>((a, c) => [...a, (a.length ? a[a.length - 1] : 0) + c], []);
  const pb = mode === 'disc' ? discountedPayback(cf, r) : payback(cf);
  const W = 640, H = 230, L = 64, B = 30, T = 14;
  const x = scale(-0.5, cf.length - 0.5, L, W - 8);
  const lo = Math.min(...cum, 0), hi = Math.max(...cum, 0);
  const pad = (hi - lo) * 0.12 || 1;
  const y = scale(lo - pad, hi + pad, H - B, T);
  return (
    <Viz title="How long until the money comes back?" tryThis={['Switch to discounted: the bars climb more slowly, so payback takes longer.', 'Look at what happens after payback: the rule ignores it completely.']}
      caption={pb === null ? 'The cumulative cash flow never reaches zero: the project never pays back.' : `The running total turns positive during year ${Math.ceil(pb)}: ${mode === 'disc' ? 'discounted ' : ''}payback = ${yrs(pb)}.`}>
      {presets.length > 1 && <Presets items={presets.map((p, k) => ({ label: p.label, onClick: () => { setI(k); if (p.r !== undefined) setR(p.r); }, active: k === i }))} />}
      {discountable && <Seg label="Cash flows" value={mode} onChange={setMode} options={[{ v: 'plain', label: 'Payback' }, { v: 'disc', label: 'Discounted payback' }]} />}
      {discountable && mode === 'disc' && <div className="controls"><Slider label="Discount rate" value={r} min={0} max={0.3} step={0.005} onChange={setR} format={(v) => pct(v)} /></div>}
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cumulative cash flow by year">
        <line className="axis" x1={L} x2={W - 4} y1={y(0)} y2={y(0)} />
        {cum.map((c, t) => (
          <g key={t}>
            <SvgBar x={x(t) - 22} width={44} base={y(0)} top={y(c)} fill={c >= 0 ? 'var(--green)' : 'var(--red)'} label={`End of year ${t}: ${money(c, 0)}`} />
            <text className="lbl" x={x(t)} y={c >= 0 ? y(c) - 6 : y(c) + 14} textAnchor="middle" style={{ fontSize: 10 }}>{money(c, 0)}</text>
            <text x={x(t)} y={H - 10} textAnchor="middle">Year {t}</text>
          </g>
        ))}
        {pb !== null && <line x1={x(pb)} x2={x(pb)} y1={T} y2={H - B} stroke="var(--yellow)" strokeWidth={2} strokeDasharray="5 4" />}
        {pb !== null && <text className="lbl" x={x(pb) + 6} y={T + 12} style={{ fill: 'var(--yellow)' }}>payback {pb.toFixed(2)}</text>}
      </svg>
      <div className="readouts">
        <Stat label={mode === 'disc' ? 'Discounted payback' : 'Payback'} value={yrs(pb)} tone="gold" />
        {discountable && <Stat label="The other one" value={yrs(mode === 'disc' ? payback(cf) : discountedPayback(cf, r))} sub={mode === 'disc' ? 'plain payback' : `discounted at ${pct(r)}`} />}
        <Stat label="NPV (for comparison)" value={money(npv(cf, r))} tone={npv(cf, r) >= 0 ? 'green' : 'red'} sub={`at ${pct(r)}`} />
      </div>
    </Viz>
  );
}

// ---------------------------------------------------------------------------------------------------
/** NPV against the discount rate for one or two projects: IRRs where a curve crosses zero, the crossover where they meet. */
export function NpvProfile({ title = 'The NPV profile', a, b, labels = ['Project A', 'Project B'], rMax = 0.5, r0 = 0.1, tryThis }: { title?: string; a: number[]; b?: number[]; labels?: [string, string]; rMax?: number; r0?: number; tryThis?: string[] }) {
  const [r, setR] = useState(r0);
  const W = 640, H = 250, L = 60, B = 32, T = 14;
  const x = scale(0, rMax, L, W - 8);
  const steps = 120;
  const pts = (cf: number[]) => Array.from({ length: steps + 1 }, (_, k) => { const rr = (rMax * k) / steps; return [rr, npv(cf, rr)] as const; });
  const pa = pts(a), pb = b ? pts(b) : [];
  const vals = [...pa, ...pb].map((p) => p[1]);
  const lo = Math.min(...vals, 0), hi = Math.max(...vals, 0);
  const pad = (hi - lo) * 0.08 || 1;
  const y = scale(lo - pad, hi + pad, H - B, T);
  const path = (ps: readonly (readonly [number, number])[]) => ps.map(([rr, v], k) => `${k ? 'L' : 'M'} ${x(rr)} ${y(v)}`).join(' ');
  const ia = irrs(a).filter((v) => v >= 0 && v <= rMax), ib = b ? irrs(b).filter((v) => v >= 0 && v <= rMax) : [];
  const cr = b ? crossover(a, b) : null;
  const va = npv(a, r), vb = b ? npv(b, r) : 0;
  const caption = b
    ? `At ${pct(r)}: ${labels[0]} NPV ${money(va)}, ${labels[1]} NPV ${money(vb)}. ${va > vb ? labels[0] : labels[1]} adds more value${cr !== null && cr <= rMax ? `; the curves cross at ${pct(cr)}` : ''}.`
    : ia.length > 1
      ? `This curve crosses zero ${ia.length} times (IRRs ${ia.map((v) => pct(v)).join(' and ')}): the IRR rule can't decide. At ${pct(r)} the NPV is ${money(va)}.`
      : `NPV falls as the rate rises and hits zero at the IRR${ia.length ? ` (${pct(ia[0])})` : ''}. At ${pct(r)} the NPV is ${money(va)}.`;
  return (
    <Viz title={title} tryThis={tryThis ?? ['Drag the rate across the point where the curve meets zero: the decision flips there.']} caption={caption}>
      <div className="controls"><Slider label="Discount rate r" value={r} min={0} max={rMax} step={0.0025} onChange={setR} format={(v) => pct(v)} /></div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="NPV profile">
        <line className="axis" x1={L} x2={W - 4} y1={y(0)} y2={y(0)} />
        <line className="axis" x1={L} x2={L} y1={T} y2={H - B} />
        {[0, 0.25, 0.5, 0.75, 1].map((f) => <text key={f} x={x(rMax * f)} y={H - 10} textAnchor="middle">{pct(rMax * f, 0)}</text>)}
        <text x={L - 6} y={y(hi) + 4} textAnchor="end">{money(hi, 0)}</text>
        <path d={path(pa)} fill="none" stroke="var(--green)" strokeWidth={3} />
        {b && <path d={path(pb)} fill="none" stroke="var(--cyan)" strokeWidth={3} />}
        {ia.map((v) => <circle key={'a' + v} cx={x(v)} cy={y(0)} r={5} fill="var(--green)" />)}
        {ib.map((v) => <circle key={'b' + v} cx={x(v)} cy={y(0)} r={5} fill="var(--cyan)" />)}
        {cr !== null && cr <= rMax && <circle cx={x(cr)} cy={y(npv(a, cr))} r={6} fill="none" stroke="var(--yellow)" strokeWidth={2.5} />}
        <line x1={x(r)} x2={x(r)} y1={T} y2={H - B} stroke="var(--muted)" strokeDasharray="4 4" />
        <circle cx={x(r)} cy={y(va)} r={5} fill="var(--yellow)" />
        {b && <circle cx={x(r)} cy={y(vb)} r={5} fill="var(--yellow)" />}
      </svg>
      <div className="legend">
        <span><i style={{ background: 'var(--green)' }} />{b ? labels[0] : 'NPV'}</span>
        {b && <span><i style={{ background: 'var(--cyan)' }} />{labels[1]}</span>}
        <span>● where a curve meets zero = IRR</span>
        {cr !== null && <span>○ crossover rate</span>}
      </div>
      <div className="readouts">
        <Stat label={b ? `NPV ${labels[0]}` : 'NPV at r'} value={money(va)} tone={va >= 0 ? 'green' : 'red'} />
        {b && <Stat label={`NPV ${labels[1]}`} value={money(vb)} tone={vb >= 0 ? 'green' : 'red'} />}
        <Stat label={b ? `IRR ${labels[0]}` : ia.length > 1 ? 'IRRs' : 'IRR'} value={ia.length ? ia.map((v) => pct(v)).join(' & ') : 'none'} tone="gold" />
        {b && <Stat label={`IRR ${labels[1]}`} value={ib.length ? ib.map((v) => pct(v)).join(' & ') : 'none'} tone="blue" />}
        {b && <Stat label="Crossover rate" value={cr !== null ? pct(cr) : 'none'} tone="purple" />}
      </div>
    </Viz>
  );
}

// ---------------------------------------------------------------------------------------------------
/** WACC builder: weights and costs of each source, the after-tax cost of debt, and what each contributes. */
export function WaccBuilder() {
  const [s, setS] = useState({ wd: 0.4, wp: 0.1, kd: 0.1, kp: 0.119, ke: 0.15, t: 0.4 });
  const set = (p: Partial<typeof s>) => setS((o) => ({ ...o, ...p }));
  const we = Math.max(0, 1 - s.wd - s.wp);
  const parts = [s.wd * s.kd * (1 - s.t), s.wp * s.kp, we * s.ke];
  const total = parts[0] + parts[1] + parts[2];
  return (
    <Viz title="Build a WACC" tryThis={['Load "New stock": the equity cost rises to 16.25% and so does the WACC.', 'Raise the tax rate: debt gets cheaper after tax, so the WACC falls.']}
      caption={`WACC = ${pct(s.wd, 0)} × ${pct(s.kd)} × (1 − ${pct(s.t, 0)}) + ${pct(s.wp, 0)} × ${pct(s.kp)} + ${pct(we, 0)} × ${pct(s.ke)} = ${pct(total, 2)}. Any project of average risk must beat it.`}>
      <Presets items={[
        { label: 'Green Apple: retained earnings', onClick: () => setS({ wd: 0.4, wp: 0.1, kd: 0.1, kp: 0.119, ke: 0.15, t: 0.4 }), active: s.ke === 0.15 && s.wd === 0.4 },
        { label: 'Green Apple: new stock', onClick: () => setS({ wd: 0.4, wp: 0.1, kd: 0.1, kp: 0.119, ke: 0.1625, t: 0.4 }), active: s.ke === 0.1625 },
        { label: 'All equity', onClick: () => set({ wd: 0, wp: 0 }), active: s.wd === 0 && s.wp === 0 },
      ]} />
      <div className="controls">
        <Slider label="Weight of debt" value={s.wd} min={0} max={0.9} step={0.01} onChange={(wd) => set({ wd: Math.min(wd, 1 - s.wp) })} format={(v) => pct(v, 0)} />
        <Slider label="Weight of preferred" value={s.wp} min={0} max={0.5} step={0.01} onChange={(wp) => set({ wp: Math.min(wp, 1 - s.wd) })} format={(v) => pct(v, 0)} hint={`equity = ${pct(we, 0)}`} />
        <Slider label="Cost of debt kd (before tax)" value={s.kd} min={0.02} max={0.15} step={0.0025} onChange={(kd) => set({ kd })} format={(v) => pct(v)} />
        <Slider label="Tax rate T" value={s.t} min={0} max={0.5} step={0.01} onChange={(t) => set({ t })} format={(v) => pct(v, 0)} hint={`after-tax kd = ${pct(s.kd * (1 - s.t))}`} />
        <Slider label="Cost of preferred kp" value={s.kp} min={0.04} max={0.16} step={0.0025} onChange={(kp) => set({ kp })} format={(v) => pct(v)} />
        <Slider label="Cost of equity ke" value={s.ke} min={0.06} max={0.25} step={0.0025} onChange={(ke) => set({ ke })} format={(v) => pct(v)} />
      </div>
      <div className="readouts">
        <Stat label="Debt adds" value={pct(parts[0], 2)} tone="green" sub="after tax" />
        <Stat label="Preferred adds" value={pct(parts[1], 2)} tone="blue" />
        <Stat label="Equity adds" value={pct(parts[2], 2)} tone="purple" />
        <Stat label="WACC" value={pct(total, 2)} tone="gold" />
      </div>
    </Viz>
  );
}

// ---------------------------------------------------------------------------------------------------
/** The security market line: required return rises in a straight line with beta. */
export function CapmLine() {
  const [s, setS] = useState({ rf: 0.05, km: 0.13, beta: 1.2 });
  const set = (p: Partial<typeof s>) => setS((o) => ({ ...o, ...p }));
  const ke = capm(s.rf, s.beta, s.km);
  const W = 640, H = 230, L = 50, B = 30, T = 14;
  const x = scale(-0.5, 2.5, L, W - 8);
  const y = scale(-0.05, 0.35, H - B, T);
  return (
    <Viz title="CAPM: more market risk, more required return" tryThis={['Set beta to 1: the cost of equity equals the market return.', 'Set beta to 0: investors only ask for the risk-free rate.']}
      caption={`ke = ${pct(s.rf)} + ${s.beta.toFixed(2)} × (${pct(s.km)} − ${pct(s.rf)}) = ${pct(ke, 2)}. The slope of the line is the equity risk premium (${pct(s.km - s.rf)}).`}>
      <div className="controls">
        <Slider label="Beta β" value={s.beta} min={-0.5} max={2.5} step={0.05} onChange={(beta) => set({ beta })} format={(v) => v.toFixed(2)} />
        <Slider label="Risk-free rate" value={s.rf} min={0} max={0.1} step={0.0025} onChange={(rf) => set({ rf })} format={(v) => pct(v)} />
        <Slider label="Market return" value={s.km} min={0.04} max={0.2} step={0.0025} onChange={(km) => set({ km })} format={(v) => pct(v)} />
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Security market line">
        <line className="axis" x1={L} x2={W - 4} y1={y(0)} y2={y(0)} />
        <line className="axis" x1={x(0)} x2={x(0)} y1={T} y2={H - B} />
        <line x1={x(-0.5)} y1={y(capm(s.rf, -0.5, s.km))} x2={x(2.5)} y2={y(capm(s.rf, 2.5, s.km))} stroke="var(--cyan)" strokeWidth={3} />
        <circle cx={x(1)} cy={y(s.km)} r={5} fill="var(--muted)" />
        <text x={x(1) + 8} y={y(s.km) + 14}>market (β = 1)</text>
        <circle cx={x(s.beta)} cy={y(ke)} r={7} fill="var(--yellow)" />
        <text className="lbl" x={x(s.beta) + 10} y={y(ke) - 8}>{pct(ke, 1)}</text>
        {[0, 1, 2].map((bb) => <text key={bb} x={x(bb)} y={H - 10} textAnchor="middle">β = {bb}</text>)}
      </svg>
      <div className="readouts">
        <Stat label="Equity risk premium" value={pct(s.km - s.rf)} tone="blue" />
        <Stat label="Cost of equity ke" value={pct(ke, 2)} tone="gold" />
      </div>
    </Viz>
  );
}
