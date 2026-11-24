'use client';
// On-screen BA II Plus: the real key layout (with the 2ND labels above the keys), the LCD with its indicators,
// and physical-keyboard shortcuts. All behaviour lives in lib/ba2.ts.
import { useCallback, useRef, useState, type KeyboardEvent } from 'react';
import { BA2, KEYBOARD, SECOND, type Key } from '@/lib/ba2';

type Cell = { k: Key; label: string; cls?: string; tall?: boolean };

// 9 rows × 5 columns, top to bottom, as on the calculator
const ROWS: Cell[][] = [
  [{ k: '2ND', label: '2ND', cls: 'second' }, { k: 'CPT', label: 'CPT' }, { k: 'ENTER', label: 'ENTER' }, { k: 'UP', label: '↑' }, { k: 'DOWN', label: '↓' }],
  [{ k: 'ONOFF', label: 'ON|OFF' }, { k: 'CF', label: 'CF' }, { k: 'NPV', label: 'NPV' }, { k: 'IRR', label: 'IRR' }, { k: 'RIGHT', label: '→' }],
  [{ k: 'N', label: 'N', cls: 'tvm' }, { k: 'IY', label: 'I/Y', cls: 'tvm' }, { k: 'PV', label: 'PV', cls: 'tvm' }, { k: 'PMT', label: 'PMT', cls: 'tvm' }, { k: 'FV', label: 'FV', cls: 'tvm' }],
  [{ k: '%', label: '%' }, { k: 'SQRT', label: '√x' }, { k: 'SQ', label: 'x²' }, { k: 'RECIP', label: '1/x' }, { k: 'DIV', label: '÷' }],
  [{ k: 'INV', label: 'INV' }, { k: '(', label: '(' }, { k: ')', label: ')' }, { k: 'POW', label: 'yˣ' }, { k: 'MUL', label: '×' }],
  [{ k: 'LN', label: 'LN' }, { k: '7', label: '7', cls: 'num' }, { k: '8', label: '8', cls: 'num' }, { k: '9', label: '9', cls: 'num' }, { k: 'SUB', label: '−' }],
  [{ k: 'STO', label: 'STO' }, { k: '4', label: '4', cls: 'num' }, { k: '5', label: '5', cls: 'num' }, { k: '6', label: '6', cls: 'num' }, { k: 'ADD', label: '+' }],
  [{ k: 'RCL', label: 'RCL' }, { k: '1', label: '1', cls: 'num' }, { k: '2', label: '2', cls: 'num' }, { k: '3', label: '3', cls: 'num' }, { k: 'EQ', label: '=', tall: true }],
  [{ k: 'CEC', label: 'CE|C' }, { k: '0', label: '0', cls: 'num' }, { k: '.', label: '.', cls: 'num' }, { k: 'NEG', label: '+|−', cls: 'num' }],
];

const IND: [keyof ReturnType<BA2['display']>['ind'], string][] = [
  ['second', '2ND'], ['inv', 'INV'], ['hyp', 'HYP'], ['compute', 'COMPUTE'], ['enter', 'ENTER'], ['set', 'SET'],
  ['up', '↑'], ['down', '↓'], ['del', 'DEL'], ['ins', 'INS'], ['bgn', 'BGN'], ['rad', 'RAD'],
];

export default function BAIIPlus({ onResult }: { onResult: (value: number, label: string) => void }) {
  const calc = useRef<BA2 | null>(null);
  calc.current ??= new BA2();
  const [, setTick] = useState(0);
  const seq = useRef(0);

  const press = useCallback((k: Key) => {
    const c = calc.current!;
    c.press(k);
    if (c.result.seq !== seq.current) {
      seq.current = c.result.seq;
      onResult(c.result.value, c.result.label && c.result.label !== '=' ? `BA II Plus · ${c.result.label}` : 'BA II Plus');
    }
    setTick((t) => t + 1);
  }, [onResult]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    let k: Key | undefined = KEYBOARD[e.key];
    if (e.key === 'Enter' && calc.current!.ws) k = 'ENTER';
    if (!k) return;
    e.preventDefault();
    press(k);
  };

  const d = calc.current.display();
  return (
    <div className="ba2" tabIndex={0} onKeyDown={onKeyDown} aria-label="BA II Plus financial calculator">
      <div className="ba2-brand"><b>BA II PLUS</b><small>Financial calculator</small></div>
      <div className="ba2-lcd" role="status" aria-live="polite" aria-label={`${d.label ? d.label + ' ' : ''}${d.text}`}>
        <div className="ba2-ind">
          {IND.map(([id, label]) => <span key={id} className={d.ind[id] ? 'on' : ''}>{label}</span>)}
        </div>
        <div className="ba2-main">
          <span className="ba2-label">{d.label}{d.label && d.label !== 'RST' ? '=' : ''}{d.mark === '*' && <i className="ba2-star">*</i>}</span>
          <span className="ba2-text">{d.text}</span>
        </div>
      </div>
      <div className="ba2-keys">
        {ROWS.flatMap((row, r) => row.map((cell, c) => (
          <div key={cell.k} className={`ba2-cell ${cell.tall ? 'tall' : ''}`} style={{ gridRow: cell.tall ? `${r + 1} / span 2` : r + 1, gridColumn: c + 1 }}>
            <span className="ba2-2nd">{SECOND[cell.k] ?? ' '}</span>
            <button type="button" className={`ba2-key ${cell.cls ?? ''}`} onClick={() => press(cell.k)} aria-label={SECOND[cell.k] ? `${cell.label} (2ND: ${SECOND[cell.k]})` : cell.label}>
              {cell.label}
            </button>
          </div>
        )))}
      </div>
      <p className="ba2-help">Works like the real BA II Plus: press <b>2ND</b> for the functions printed above the keys, <b>2ND QUIT</b> to leave a worksheet, <b>CE|C</b> to clear. Keyboard: digits, + − * / ^ ( ), Enter, Backspace, ↑ ↓.</p>
    </div>
  );
}
