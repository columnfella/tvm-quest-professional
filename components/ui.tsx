'use client';
import { AnimatePresence, m } from 'framer-motion';
import { X } from 'lucide-react';
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { isDisplayLine, renderTex, splitTex } from '@/lib/tex';

/** Renders ^{sup} and _{sub} markup in plain text. */
function Scripts({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  const re = /([\^_])\{([^}]*)\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(m[1] === '^' ? <sup key={k++}>{m[2]}</sup> : <sub key={k++}>{m[2]}</sub>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

/** Text with typeset maths: \( inline \) and \[ displayed \] formulas (KaTeX), plus ^{sup} and _{sub}. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {splitTex(text).map((p, i) =>
        'tex' in p
          ? <span key={i} className={p.display ? 'math-block' : 'math-inline'} dangerouslySetInnerHTML={{ __html: renderTex(p.tex, p.display) }} />
          : <Scripts key={i} text={p.text} />,
      )}
    </>
  );
}

/** Formula-sheet lines: displayed formulas centred on their own row, other lines as short notes. */
export function SheetLines({ lines }: { lines: string[] }) {
  return (
    <div className="sheet-lines">
      {lines.map((l, i) => (isDisplayLine(l)
        ? <div key={i} className="sheet-math"><Rich text={l} /></div>
        : <p key={i} className="sheet-note"><Rich text={l} /></p>))}
    </div>
  );
}

/** Like Rich, plus **bold** spans (used by the key-concepts cards). */
export function RichText({ text }: { text: string }) {
  return <>{text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <b key={i}><Rich text={part} /></b> : <Rich key={i} text={part} />))}</>;
}

/** Question text: blank lines split paragraphs; ``` fences mark preformatted blocks (tables, cash flows). */
export function QText({ text }: { text: string }) {
  const parts = text.split(/```\n?/);
  return (
    <>
      {parts.flatMap((part, i) =>
        i % 2 === 1
          ? [<pre key={i} className="stem-pre">{part.replace(/\n$/, '')}</pre>]
          : part.split(/\n\s*\n/).map((para) => para.trim()).filter(Boolean).map((para, j) => <p key={`${i}-${j}`}><Rich text={para} /></p>),
      )}
    </>
  );
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { ref?: React.Ref<HTMLButtonElement>; variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; block?: boolean };
export function Btn({ variant = 'primary', block, className = '', ...rest }: BtnProps) {
  return <button {...rest} className={`btn btn-${variant} ${block ? 'block' : ''} ${className}`} />;
}

export function Modal({ open, onClose, children, title, wide }: { open: boolean; onClose: () => void; children: React.ReactNode; title?: string; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  // rendered into <body> so no page container (sticky sidebar, animated screen) can trap it under the top bar
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <m.div className="modal-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <m.div
            className={`modal ${wide ? 'wide' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: 8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 8, opacity: 0 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-head">
              {title && <h2>{title}</h2>}
              <button className="icon-btn" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            {children}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function Bar({ value, color = 'var(--accent)', height = 6 }: { value: number; color?: string; height?: number }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="bar" style={{ height }} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
      <div className="bar-fill" style={{ background: color, width: `${pct}%` }} />
    </div>
  );
}

/** Two-letter initials for the account chip. */
export const initials = (name = '') => name.replace(/_/g, ' ').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return <span className="spinner" role="status" aria-label={label} />;
}
