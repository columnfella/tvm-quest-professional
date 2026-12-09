'use client';
import { Activity, ArrowLeft, NotebookPen, BookOpen, Check, ChevronRight, ClipboardList, Clock, GraduationCap, Lightbulb, ListChecks, Shuffle, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { loadChapter, useCourse, type Chapter, type Lesson, type QuizAction } from '@/lib/course';
import type { LearnLesson } from '@/lib/learn';
import type { Game } from '@/lib/store';
import { learnLessons } from '@/lessons';
import { chapterProgress } from './Home';
import { ConceptBoard } from './ConceptMap';
import Notebook from './Notes';
import { QuizChecklist, QuizCoverage } from './QuizPrep';
import { Bar, Btn, Modal, Rich, RichText, SheetLines } from './ui';

/** "Best 80%" for a finished set, nothing otherwise. */
const best = (acc: number | undefined) => (acc === undefined ? null : `Best ${Math.round(acc * 100)}%`);

function LessonRow({ lesson, n, g, onPlay }: { lesson: Lesson; n: number; g: Game; onPlay: () => void }) {
  const course = useCourse();
  const prog = g.state.lessons[lesson.id];
  const d = course.diff(lesson.difficulty);
  const isMatch = lesson.kind === 'match';
  return (
    <button className={`row-item ${prog?.done ? 'done' : ''}`} onClick={onPlay}>
      <span className="row-num">{prog?.done ? <Check size={14} strokeWidth={3} /> : isMatch ? 'M' : n}</span>
      <span className="row-main">
        <span className="row-title">{lesson.title}</span>
        <span className="row-meta">
          {isMatch ? `Term matching · ${lesson.pairCount} pairs` : `${lesson.questionKeys.length} questions`}
          <span className="diff" style={{ ['--d' as string]: d.color }}>{d.label}</span>
        </span>
      </span>
      {prog?.done && <span className="row-score">{best(prog.bestAcc)}</span>}
      <ChevronRight size={16} className="row-go" aria-hidden />
    </button>
  );
}

/** Interactive lessons of the chapter (the Learn tab). */
function LearnList({ lessons, g, onLearn, skip = [] }: { lessons: LearnLesson[]; g: Game; onLearn: (l: LearnLesson) => void; skip?: string[] }) {
  const done = lessons.filter((l) => g.state.lessons[l.id]?.done).length;
  return (
    <section className="sec">
      <div className="sec-head">
        <h2>Interactive lessons</h2>
        <p className="muted">Concept, interactive model, formula and practice questions. {done} of {lessons.length} completed.</p>
      </div>
      <ol className="row-list">
        {lessons.map((l, i) => {
          const prog = g.state.lessons[l.id];
          return (
            <li key={l.id}>
              <button className={`row-item tall ${prog?.done ? 'done' : ''}`} onClick={() => onLearn(l)}>
                <span className="row-num">{prog?.done ? <Check size={14} strokeWidth={3} /> : i + 1}</span>
                <span className="row-main">
                  <span className="row-title">{l.title}</span>
                  <span className="row-desc">{l.summary}</span>
                  <span className="row-meta"><Clock size={12} /> {l.minutes} min{skip.includes(l.slug) && <span className="quiz-skip">Not on the quiz</span>}</span>
                </span>
                {prog?.done && <span className="row-score">{best(prog.bestAcc)}</span>}
                <span className="row-cta">{prog?.done ? 'Review' : 'Start'}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Every hint card and term pair of the chapter, free to read: a quick revision sheet. */
function CheatSheet({ chapter, open, onClose }: { chapter: Chapter; open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Formula sheet" wide>
      <p className="muted small" style={{ marginBottom: 12 }}>{chapter.title}: key formulas and definitions.</p>
      <div className="sheet-grid">
        {chapter.hints.map((h, i) => (
          <section key={i} className="sheet-card">
            <h3>{h.title}</h3>
            <SheetLines lines={h.lines} />
          </section>
        ))}
      </div>
      {chapter.pairs.length > 0 && (
        <>
          <h3 className="sheet-title">{chapter.pairsTitle}</h3>
          <table className="sheet-table">
            <tbody>
              {chapter.pairs.map((p, i) => (
                <tr key={i}><th>{p.left}</th><td><Rich text={p.right} /></td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Modal>
  );
}

/** The chapter's key ideas in plain words: a review to read alongside the formula sheet. */
function KeyConcepts({ chapter, open, onClose }: { chapter: Chapter; open: boolean; onClose: () => void }) {
  const hasPictures = chapter.concepts.some((c) => c.diagrams.length > 0);
  const [text, setText] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Key concepts" wide>
      <div className="kc-top">
        <p className="muted small">{chapter.title}: {hasPictures && !text ? 'each idea as a picture, so you can remember it by its shape.' : 'the main ideas to understand before practising.'}</p>
        {hasPictures && (
          <div className="seg kc-seg" role="tablist" aria-label="Show key concepts as">
            <button role="tab" aria-selected={!text} className={!text ? 'on' : ''} onClick={() => setText(false)}>Diagrams</button>
            <button role="tab" aria-selected={text} className={text ? 'on' : ''} onClick={() => setText(true)}>Text</button>
          </div>
        )}
      </div>
      <div className={`concept-list ${hasPictures && !text ? 'pictures' : ''}`}>
        {chapter.concepts.map((c, i) => <ConceptBoard key={i} c={c} n={i + 1} text={text} />)}
      </div>
    </Modal>
  );
}

const LEARN = 'learn'; // tab id of the interactive lessons

export default function ChapterView({ g, chapter, onBack, onPlay, onQuick, onLearn, onExam, onEvaluate }: { g: Game; chapter: Chapter; onBack: () => void; onPlay: (l: Lesson) => void; onQuick: (mode: 'mix' | 'review', part: string) => void; onLearn: (l: LearnLesson) => void; onExam?: () => void; onEvaluate?: () => void }) {
  const course = useCourse();
  const p = chapterProgress(g, chapter);
  const learn = learnLessons(chapter.id);
  const exerciseParts = course.parts.filter((pt) => chapter.sections.some((s) => s.part === pt.id));
  // the Learn tab comes first when the chapter has interactive lessons; the exercise parts follow unchanged
  const parts = learn.length
    ? [{ id: LEARN, label: 'Lessons', tagline: 'Interactive lessons', icon: '' }, ...exerciseParts]
    : exerciseParts;
  const tabKey = `quest-tab-${chapter.id}`;
  const [part, setPart] = useState(parts[0]?.id ?? '');
  const [sheet, setSheet] = useState(false);
  const [concepts, setConcepts] = useState(false);
  const [notes, setNotes] = useState(false);
  const [cover, setCover] = useState(false);
  const [plan, setPlan] = useState(false);
  /** A quiz-checklist step's button: open its lesson, practice set, sheet or exam. */
  const act = (a: QuizAction) => {
    if (a.kind === 'learn') { const l = learn.find((x) => x.slug === a.target); if (l) onLearn(l); }
    else if (a.kind === 'section') {
      const sec = chapter.sections.find((x) => x.name === a.target);
      const l = sec?.lessons.find((x) => !g.state.lessons[x.id]?.done) ?? sec?.lessons[0];
      if (l) onPlay(l);
    }
    else if (a.kind === 'exam') onExam?.();
    else if (a.kind === 'review') onQuick('review', '');
    else if (a.kind === 'sheet') setSheet(true);
    else setConcepts(true);
  };
  useEffect(() => {
    try {
      const saved = localStorage.getItem(tabKey);
      if (saved && parts.some((x) => x.id === saved)) setPart(saved);
    } catch { /* noop */ }
  }, [tabKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // warm the cache so lessons open instantly
  useEffect(() => { loadChapter(chapter.id).catch(() => { /* retried when a lesson opens */ }); }, [chapter.id]);
  const choose = (id: string) => { setPart(id); try { localStorage.setItem(tabKey, id); } catch { /* noop */ } };

  const sections = chapter.sections.filter((s) => s.part === part);
  const keys = chapter.questionKeys.filter((k) => course.questions[k].part === part);
  const missed = keys.filter((k) => g.state.missed.includes(k)).length;
  let n = 0;

  return (
    <main className="chapter" style={{ ['--c' as string]: chapter.color }}>
      <div className="chapter-top">
        <button className="back-btn" onClick={onBack}><ArrowLeft size={16} /> All chapters</button>
      </div>

      <section className="ch-hero">
        <div className="ch-hero-text">
          <small>{chapter.number !== null ? `Chapter ${chapter.number}` : 'Chapter'}</small>
          <h1>{chapter.title}</h1>
          {chapter.tagline && <p className="muted">{chapter.tagline}</p>}
        </div>
        <div className="ch-hero-side">
          <div className="ch-hero-bar">
            <span>{p.done} of {p.total} complete</span>
            <Bar value={p.total ? p.done / p.total : 0} />
          </div>
          {(chapter.hints.length > 0 || chapter.pairs.length > 0) && (
            <Btn variant="secondary" onClick={() => setSheet(true)}><BookOpen size={16} /> Formula sheet</Btn>
          )}
          {chapter.concepts.length > 0 && (
            <Btn variant="secondary" onClick={() => setConcepts(true)}><Lightbulb size={16} /> Key concepts</Btn>
          )}
          <Btn variant="secondary" onClick={() => setNotes(true)}><NotebookPen size={16} /> Notes</Btn>
        </div>
      </section>

      {(chapter.quiz || (chapter.exam && onExam)) && (
        <section className="exam-card">
          <span className="exam-card-icon"><GraduationCap size={22} /></span>
          <div className="exam-card-text">
            <h2>{chapter.quiz?.title ?? chapter.exam?.title}</h2>
            <p className="muted">{chapter.quiz ? 'See what it covers, follow the review plan step by step, then take a practice exam with the same mix as the mock quiz.' : chapter.exam?.blurb}</p>
            {chapter.exam && <small>Practice exam: {chapter.exam.groups.reduce((n, g2) => n + g2.count, 0)} questions{chapter.exam.minutes ? ` · ${chapter.exam.minutes} minutes` : ' · untimed'}</small>}
          </div>
          <div className="exam-card-actions">
            {chapter.quiz && <Btn variant="secondary" onClick={() => setCover(true)}><ListChecks size={16} /> What&apos;s on the quiz</Btn>}
            {chapter.quiz && chapter.quiz.steps.length > 0 && <Btn variant="secondary" onClick={() => setPlan(true)}><ClipboardList size={16} /> Review for the quiz</Btn>}
            {onEvaluate && <Btn variant="secondary" onClick={onEvaluate} title="Adaptive practice across every topic, with a mastery score"><Activity size={16} /> Evaluate</Btn>}
            {chapter.exam && onExam && <Btn variant="primary" onClick={onExam}>Start exam</Btn>}
          </div>
        </section>
      )}

      {parts.length > 1 && (
        <div className="tabs" role="tablist">
          {parts.map((pt) => {
            const count = pt.id === LEARN ? learn.length : chapter.questionKeys.filter((k) => course.questions[k].part === pt.id).length;
            return (
              <button key={pt.id} role="tab" aria-selected={part === pt.id} className={`tab ${part === pt.id ? 'on' : ''}`} onClick={() => choose(pt.id)}>
                {pt.label} <span className="tab-count">{count}</span>
              </button>
            );
          })}
        </div>
      )}

      {part === LEARN && <LearnList lessons={learn} g={g} onLearn={onLearn} skip={chapter.quiz?.skipLearn} />}

      {part !== LEARN && keys.length > 0 && (
        <div className="quick-row">
          <Btn variant="primary" onClick={() => onQuick('mix', part)}><Shuffle size={16} /> Practice {course.quickPracticeSize} random questions</Btn>
          {onEvaluate && !chapter.quiz && !chapter.exam && <Btn variant="secondary" onClick={onEvaluate}><Activity size={16} /> Evaluate</Btn>}
          <Btn variant="secondary" onClick={() => onQuick('review', part)} disabled={missed === 0} title={missed ? '' : 'No incorrect answers to review yet'}>
            <Undo2 size={16} /> Review incorrect{missed ? ` (${missed})` : ''}
          </Btn>
        </div>
      )}

      {sections.map((sec) => (
        <section key={sec.id} className="sec">
          <div className="sec-head">
            <h2>{sec.name}</h2>
            {sec.blurb && <p className="muted">{sec.blurb}</p>}
          </div>
          <div className="row-list">
            {sec.lessons.map((l) => {
              if (l.kind === 'quiz') n++;
              return <LessonRow key={l.id} lesson={l} n={n} g={g} onPlay={() => onPlay(l)} />;
            })}
          </div>
        </section>
      ))}

      <CheatSheet chapter={chapter} open={sheet} onClose={() => setSheet(false)} />
      <KeyConcepts chapter={chapter} open={concepts} onClose={() => setConcepts(false)} />
      <Notebook open={notes} onClose={() => setNotes(false)} chapterId={chapter.id} chapterTitle={chapter.title} />
      <QuizCoverage chapter={chapter} open={cover} onClose={() => setCover(false)} onChecklist={() => setPlan(true)} />
      <QuizChecklist chapter={chapter} g={g} open={plan} onClose={() => setPlan(false)} onAction={act} />
    </main>
  );
}
