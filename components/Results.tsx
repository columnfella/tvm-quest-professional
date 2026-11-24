'use client';
import { useEffect, useRef } from 'react';
import { useCourse, type Lesson } from '@/lib/course';
import { recordLesson, type Game } from '@/lib/store';
import type { LessonResult } from './Lesson';
import { Btn } from './ui';

export default function Results({ g, lesson, r, nextId, onBack, onRetry, onNext }: { g: Game; lesson: Lesson; r: LessonResult; nextId: string | null; onBack: () => void; onRetry: (() => void) | null; onNext: (id: string) => void }) {
  const course = useCourse();
  const tracked = !!course.lessonMap[lesson.id]; // quick practice / review aren't saved as lesson progress
  const applied = useRef(false);
  const acc = r.total ? r.correctFirst / r.total : 1;
  const secs = Math.round(r.ms / 1000);

  useEffect(() => {
    if (applied.current) return;
    applied.current = true;
    g.update((s) => (tracked ? recordLesson(s, lesson.id, acc) : s));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const chapter = course.chapterMap[lesson.chapterId];
  const prevBest = g.state.lessons[lesson.id]?.bestAcc;

  return (
    <main className="results">
      <div className="card results-card">
        <small className="eyebrow">{chapter ? chapter.title : 'Practice'}</small>
        <h1>{lesson.title}</h1>
        <p className="muted">{tracked ? 'Set complete.' : !onRetry ? 'Review complete: every question you had missed is now answered correctly.' : 'Practice session complete.'}</p>

        <div className="score">
          <span className="score-value">{Math.round(acc * 100)}%</span>
          <span className="muted">{r.kind === 'match' ? 'accuracy' : 'correct on first attempt'}</span>
        </div>

        <dl className="kv">
          <div><dt>{r.kind === 'match' ? 'Pairs' : 'Questions'}</dt><dd>{r.total}</dd></div>
          <div><dt>{r.kind === 'match' ? 'Correct first time' : 'Correct first time'}</dt><dd>{r.correctFirst}</dd></div>
          <div><dt>{r.kind === 'match' ? 'Incorrect attempts' : 'Questions retried'}</dt><dd>{r.mistakes}</dd></div>
          <div><dt>Time</dt><dd>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</dd></div>
          {tracked && prevBest !== undefined && <div><dt>Best score</dt><dd>{Math.round(Math.max(prevBest, acc) * 100)}%</dd></div>}
        </dl>

        <div className="btn-row">
          {onRetry && <Btn variant="secondary" onClick={onRetry}>Try again</Btn>}
          {nextId ? <Btn variant="primary" onClick={() => onNext(nextId)}>Next set</Btn> : <Btn variant="primary" onClick={onBack}>Back to chapter</Btn>}
        </div>
        {nextId && <button className="link-btn" onClick={onBack}>Back to chapter</button>}
      </div>
    </main>
  );
}
