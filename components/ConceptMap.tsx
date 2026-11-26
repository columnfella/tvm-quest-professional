'use client';
// Key concepts as pictures: every concept card can carry diagrams (comparison table, priority ladder, nested sets,
// flow, decision branch, equation) so the ideas can be remembered as shapes and positions, not only as sentences.
import { ArrowDown, ArrowRight } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import type { Concept, Diagram, DiagramNode } from '@/lib/course';
import { RichText } from './ui';

function Node({ n, className = '' }: { n: DiagramNode; className?: string }) {
  return (
    <div className={`dg-node ${n.tone ? `tone-${n.tone}` : ''} ${className}`}>
      <b><RichText text={n.label} /></b>
      {n.sub && <span><RichText text={n.sub} /></span>}
    </div>
  );
}

export function DiagramView({ d }: { d: Diagram }) {
  return (
    <figure className={`dg dg-${d.kind}`}>
      {d.title && <figcaption className="dg-title">{d.title}</figcaption>}
      {d.kind === 'compare' && (
        <div className="dg-compare" style={{ ['--cols' as string]: d.cols.length }}>
          <span className="dg-corner" />
          {d.cols.map((c, i) => <b key={i} className={`dg-col c${i}`}>{c}</b>)}
          {d.rows.map((r, i) => (
            <Fragment key={i}>
              <span className="dg-rowlabel"><RichText text={r[0] ?? ''} /></span>
              {d.cols.map((_, j) => <span key={j} className={`dg-cell c${j}`}><RichText text={r[j + 1] ?? ''} /></span>)}
            </Fragment>
          ))}
        </div>
      )}
      {d.kind === 'ladder' && (
        <ol className="dg-ladder">
          {d.steps.map((s, i) => (
            <li key={i}>
              <span className="dg-rank">{i + 1}</span>
              <Node n={s} />
            </li>
          ))}
        </ol>
      )}
      {d.kind === 'nest' && (
        <div className="dg-nest">
          {d.steps.reduceRight<ReactNode>((inner, s, i) => (
            <div className={`dg-ring r${i}`} key={i}>
              <Node n={s} className="dg-ring-label" />
              {inner}
            </div>
          ), null)}
        </div>
      )}
      {d.kind === 'flow' && (
        <div className="dg-flow">
          {d.steps.map((s, i) => (
            <Fragment key={i}>
              {i > 0 && <span className="dg-arrow" aria-hidden><ArrowRight className="h" size={18} /><ArrowDown className="v" size={18} /></span>}
              <Node n={s} />
            </Fragment>
          ))}
        </div>
      )}
      {d.kind === 'branch' && (
        <div className="dg-branch">
          <Node n={d.root} className="dg-root" />
          <div className="dg-stem" aria-hidden />
          <div className="dg-children" style={{ ['--n' as string]: d.children.length }}>
            {d.children.map((c, i) => <Node key={i} n={c} />)}
          </div>
        </div>
      )}
      {d.kind === 'equation' && (
        <div className="dg-eq">
          {d.parts.map((p, i) => (
            <Fragment key={i}>
              {i > 0 && <span className="dg-op">{d.ops[i - 1] ?? '+'}</span>}
              <Node n={p} />
            </Fragment>
          ))}
        </div>
      )}
      {d.note && <p className="dg-note"><RichText text={d.note} /></p>}
    </figure>
  );
}

/** One concept as a board: its diagrams, or its bullet points when it has none (or the reader picked text). */
export function ConceptBoard({ c, n, text }: { c: Concept; n: number; text: boolean }) {
  const pictures = !text && c.diagrams.length > 0;
  return (
    <section className={`concept-card dg-board k${(n - 1) % 6}`}>
      <h3><span className="concept-n">{n}</span>{c.title}</h3>
      {c.intro && <p className="dg-intro"><RichText text={c.intro} /></p>}
      {pictures ? c.diagrams.map((d, i) => <DiagramView key={i} d={d} />) : <ul>{c.points.map((p, j) => <li key={j}><RichText text={p} /></li>)}</ul>}
    </section>
  );
}
