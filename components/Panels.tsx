'use client';
import { useEffect, useState } from 'react';
import { useCourse } from '@/lib/course';
import type { Game } from '@/lib/store';
import { NAME_MAX, validateName } from '@/lib/username';
import { LinkDevice } from './Link';
import { Btn, Modal, initials } from './ui';

type G = Game;

/** Change your name; progress stays. `required`: the site owner asked for a new name. */
export function RenamePanel({ open, onClose, g, required }: { open: boolean; onClose: () => void; g: G; required?: boolean }) {
  const [name, setName] = useState('');
  const [serverErr, setServerErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setName(''); setServerErr(null); } }, [open]);
  const localErr = name.trim() ? validateName(name) : null;
  const err = localErr ?? serverErr;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || localErr || !name.trim()) return;
    setBusy(true);
    const r = await g.rename(name);
    setBusy(false);
    if (r) setServerErr(r); else onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={required ? 'Choose a new name' : 'Change display name'}>
      <form className="stack" onSubmit={save}>
        <p className="small">{required ? <>Your name was temporarily changed to <b>{g.profile?.name}</b>. Please choose a new one; your progress is kept.</> : <>Your progress is kept.</>}</p>
        <input className={`text-input ${err ? 'bad' : ''}`} value={name} maxLength={NAME_MAX} autoComplete="off" spellCheck={false} placeholder="New name" aria-label="New name" autoFocus
          onChange={(e) => { setName(e.target.value.replace(/\s/g, '_')); setServerErr(null); }} />
        <p className={`field-hint ${err ? 'bad' : ''}`}>{err ?? '3–16 letters, numbers or underscores.'}</p>
        <div className="btn-row">
          <Btn type="button" variant="ghost" onClick={onClose}>{required ? 'Later' : 'Cancel'}</Btn>
          <Btn type="submit" variant="primary" disabled={busy || !!localErr || !name.trim()}>{busy ? 'Saving…' : 'Save'}</Btn>
        </div>
      </form>
    </Modal>
  );
}

export function ProfilePanel({ open, onClose, g, onRename }: { open: boolean; onClose: () => void; g: G; onRename: () => void }) {
  const course = useCourse();
  const s = g.state;
  const acc = s.stats.answered ? Math.round((s.stats.correct / s.stats.answered) * 100) : null;
  const setsDone = course.allLessons.filter((l) => s.lessons[l.id]?.done).length;
  const lessonsDone = Object.entries(s.lessons).filter(([k, l]) => k.startsWith('learn:') && l.done).length;
  return (
    <Modal open={open} onClose={onClose} title="Account" wide>
      <div className="profile-head">
        <span className="avatar-initials lg" aria-hidden>{initials(g.profile?.name)}</span>
        <div>
          <h3>{g.profile?.name}</h3>
          <button className="link-btn" onClick={onRename}>Change display name</button>
        </div>
      </div>
      <div className="stat-grid">
        {[
          [`${setsDone} / ${course.allLessons.length}`, 'Exercise sets completed'],
          [lessonsDone, 'Interactive lessons completed'],
          [s.stats.answered, 'Questions answered'],
          [acc === null ? '—' : `${acc}%`, 'Accuracy'],
          [s.missed.length, 'Questions to review'],
        ].map(([v, l]) => (
          <div key={l as string} className="stat-box">
            <b>{v}</b>
            <small>{l}</small>
          </div>
        ))}
      </div>
      <LinkDevice g={g} />
    </Modal>
  );
}

export function SettingsPanel({ open, onClose, g }: { open: boolean; onClose: () => void; g: G }) {
  const course = useCourse();
  const [confirm, setConfirm] = useState(false);
  return (
    <Modal open={open} onClose={() => { setConfirm(false); onClose(); }} title="Settings">
      <div className="settings-row">
        <span><b>Reset progress</b><small>Clears completed sets, scores, statistics and your review list. Your account stays.</small></span>
        {!confirm && <Btn variant="secondary" onClick={() => setConfirm(true)}>Reset…</Btn>}
      </div>
      {confirm && (
        <div className="confirm-box">
          <p>This can&apos;t be undone. Reset all progress?</p>
          <div className="btn-row">
            <Btn variant="ghost" onClick={() => setConfirm(false)}>Cancel</Btn>
            <Btn variant="danger" onClick={() => { g.reset(); setConfirm(false); onClose(); }}>Reset progress</Btn>
          </div>
        </div>
      )}
      {course.issues.length > 0 && (
        <details className="issues">
          <summary>{course.issues.length} content warning{course.issues.length === 1 ? '' : 's'}</summary>
          <ul>{course.issues.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </details>
      )}
      <p className="small muted credits">
        {course.credits ? <>{course.credits} </> : null}Icons: <a href="https://lucide.dev" target="_blank" rel="noreferrer">Lucide</a> (ISC). Fonts: Inter &amp; JetBrains Mono (OFL).
      </p>
    </Modal>
  );
}
