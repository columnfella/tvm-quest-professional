'use client';
import { Calculator, ChevronRight, Settings } from 'lucide-react';
import { useCourse, type Chapter } from '@/lib/course';
import { learnLessons } from '@/lessons';
import { progressFrom } from '@/lib/progress';
import type { Game } from '@/lib/store';
import type { PanelId } from './Game';
import { Bar, initials } from './ui';

export function TopBar({ g, openPanel, onHome }: { g: Game; openPanel: (p: PanelId) => void; onHome: () => void }) {
  const course = useCourse();
  return (
    <header className="topbar">
      <div className="topbar-in">
        <button className="brand" onClick={onHome} title="All chapters">
          <span className="brand-mark" aria-hidden>{initials(course.title)}</span>
          <span className="brand-text">
            <b>{course.title}</b>
            {course.subtitle && <small>{course.subtitle}</small>}
          </span>
        </button>
        <nav className="topbar-actions">
          {course.calculator && (
            <button className="icon-btn" onClick={() => openPanel('calc')} aria-label="Calculator" title="Calculator (basic, TVM, cash flows)">
              <Calculator size={18} />
            </button>
          )}
          <button className="icon-btn" onClick={() => openPanel('settings')} aria-label="Settings" title="Settings">
            <Settings size={18} />
          </button>
          <button className="account-chip" onClick={() => openPanel('profile')} title="Account">
            <span className="avatar-initials" aria-hidden>{initials(g.profile?.name)}</span>
            <span className="account-name">{g.profile?.name}</span>
          </button>
        </nav>
      </div>
    </header>
  );
}

export const chapterProgress = (g: Game, ch: Chapter) => progressFrom(g.state.lessons, ch);

function ChapterRow({ ch, i, g, onOpen }: { ch: Chapter; i: number; g: Game; onOpen: () => void }) {
  const course = useCourse();
  const p = chapterProgress(g, ch);
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  const missed = ch.questionKeys.filter((k) => g.state.missed.includes(k)).length;
  const learn = learnLessons(ch.id).length;
  return (
    <button className="ch-card" style={{ ['--c' as string]: ch.color }} onClick={onOpen}>
      <span className="ch-num">{ch.number ?? i + 1}</span>
      <span className="ch-body">
        <small>{ch.number !== null ? `Chapter ${ch.number}` : 'Chapter'}</small>
        <b>{ch.title}</b>
        {ch.tagline && <em>{ch.tagline}</em>}
        <span className="ch-meta">
          {learn > 0 && <span>{learn} lessons</span>}
          {course.parts.length > 1
            ? course.parts.map((pt) => {
                const n = ch.questionKeys.filter((k) => course.questions[k].part === pt.id).length;
                return n ? <span key={pt.id}>{n} {pt.label.toLowerCase()} questions</span> : null;
              })
            : <span>{ch.questionKeys.length} questions</span>}
          {missed > 0 && <span className="ch-missed">{missed} to review</span>}
        </span>
      </span>
      <span className="ch-progress">
        <span className="ch-pct">{pct}%</span>
        <Bar value={pct / 100} />
        <small>{p.done}/{p.total} complete</small>
      </span>
      <ChevronRight className="ch-go" size={18} aria-hidden />
    </button>
  );
}

export default function Home({ g, onOpen }: { g: Game; onOpen: (chapterId: string) => void }) {
  const course = useCourse();
  const s = g.state;
  const totalDone = course.allLessons.filter((l) => s.lessons[l.id]?.done).length;
  const acc = s.stats.answered ? Math.round((s.stats.correct / s.stats.answered) * 100) : null;
  return (
    <main className="home">
      <div className="col-main">
        <div className="page-head">
          <h1>Chapters</h1>
          {(course.tagline || course.subtitle) && <p className="muted">{course.tagline || course.subtitle}</p>}
        </div>
        <div className="ch-list">
          {course.chapters.map((ch, i) => <ChapterRow key={ch.id} ch={ch} i={i} g={g} onOpen={() => onOpen(ch.id)} />)}
        </div>
        {course.chapters.length === 0 && <p className="empty">No chapters yet. Add JSON files to content/chapters/.</p>}
      </div>
      <aside className="side">
        <div className="card">
          <h3 className="card-title">Your progress</h3>
          <dl className="kv">
            <div><dt>Exercise sets completed</dt><dd>{totalDone} / {course.allLessons.length}</dd></div>
            <div><dt>Questions answered</dt><dd>{s.stats.answered}</dd></div>
            <div><dt>Accuracy</dt><dd>{acc === null ? '—' : `${acc}%`}</dd></div>
            <div><dt>Questions to review</dt><dd>{s.missed.length}</dd></div>
          </dl>
          <Bar value={course.allLessons.length ? totalDone / course.allLessons.length : 0} />
        </div>
      </aside>
    </main>
  );
}
