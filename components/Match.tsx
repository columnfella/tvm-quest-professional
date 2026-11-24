'use client';
import { X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { shuffle, useCourse, type Lesson } from '@/lib/course';
import type { Game } from '@/lib/store';
import type { LessonResult } from './Lesson';
import { Bar, Rich } from './ui';

/** Term matching: pair each term on the left with its definition or formula on the right. */
export default function Match({ lesson, onExit, onFinish }: { g: Game; lesson: Lesson; onExit: () => void; onFinish: (r: LessonResult) => void }) {
  const course = useCourse();
  const chapter = course.chapterMap[lesson.chapterId];
  const count = lesson.pairCount ?? 6;
  const pairs = useMemo(() => shuffle(chapter.pairs.map((f, i) => ({ name: f.left, formula: f.right, i }))).slice(0, count), [count, chapter]);
  const left = useMemo(() => shuffle(pairs), [pairs]);
  const right = useMemo(() => shuffle(pairs), [pairs]);
  const [pickL, setPickL] = useState<number | null>(null);
  const [pickR, setPickR] = useState<number | null>(null);
  const [done, setDone] = useState<Set<number>>(new Set());
  const [bad, setBad] = useState<number | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const t0 = useRef(Date.now());
  // the finish is delayed a moment so the last pair can be seen; leaving in that moment must not jump to results
  const finishTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (finishTimer.current) clearTimeout(finishTimer.current); }, []);

  useEffect(() => {
    if (pickL === null || pickR === null) return;
    if (pickL === pickR) {
      const nd = new Set(done).add(pickL);
      setDone(nd);
      setPickL(null);
      setPickR(null);
      if (nd.size === pairs.length) {
        const ms = Date.now() - t0.current;
        finishTimer.current = setTimeout(() => onFinish({ correctFirst: pairs.length - Math.min(mistakes, pairs.length), total: pairs.length, ms, mistakes, kind: 'match' }), 400);
      }
    } else {
      setBad(pickR);
      setMistakes((m) => m + 1);
      setTimeout(() => {
        setBad(null);
        setPickL(null);
        setPickR(null);
      }, 450);
    }
  }, [pickL, pickR]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="lesson match-screen">
      <div className="lesson-top">
        <button className="icon-btn" onClick={onExit} aria-label="Exit"><X size={18} /></button>
        <div className="lesson-title">
          <small>{lesson.title}</small>
          <Bar value={done.size / pairs.length} />
        </div>
        <span className="lesson-count">{done.size} / {pairs.length}</span>
      </div>
      <div className="lesson-body">
        <div className="q-stem">
          <p>Select a term on the left, then its match on the right.</p>
        </div>
        <div className="match-grid">
          <div className="match-col">
            {left.map((p) => (
              <button
                key={'l' + p.i}
                className={`tile ${done.has(p.i) ? 'gone' : ''} ${pickL === p.i ? 'sel' : ''}`}
                disabled={done.has(p.i)}
                onClick={() => setPickL(p.i)}
              >
                {p.name}
              </button>
            ))}
          </div>
          <div className="match-col">
            {right.map((p) => (
              <button
                key={'r' + p.i}
                className={`tile ${chapter.pairsMono ? 'formula-tile' : ''} ${done.has(p.i) ? 'gone' : ''} ${pickR === p.i ? 'sel' : ''} ${bad === p.i ? 'bad' : ''}`}
                disabled={done.has(p.i) || pickL === null}
                onClick={() => setPickR(p.i)}
              >
                <Rich text={p.formula} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
