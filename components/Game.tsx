'use client';
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from 'framer-motion';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { learnLessons } from '@/lessons';
import type { LearnLesson } from '@/lib/learn';
import { CourseProvider, shuffle, useChapterQuestions, useCourseIndex, type Course, type Lesson as L } from '@/lib/course';
import { cleanMastery, cleanMasteryMap, mergeMastery, sameMastery, type MasteryState } from '@/lib/mastery';
import { useGame } from '@/lib/store';
import ChapterView from './Chapter';
import EvaluateLoader from './Evaluate';
import ExamLoader from './Exam';
import Home, { TopBar } from './Home';
import Lesson, { type LessonResult } from './Lesson';
import Match from './Match';
import Onboarding from './Onboarding';
import Results from './Results';
import CalcDock from './Calc';
import { ProfilePanel, RenamePanel, SettingsPanel } from './Panels';
import { cleanCode, formatCode } from './Link';
import { Btn, Modal, Spinner } from './ui';

// interactive lessons (template + visuals) load only when one is opened, keeping the home page light
const LearnScreen = dynamic(() => import('./learn/LessonShell'), {
  ssr: false,
  loading: () => <div className="onboard"><Spinner label="Loading lesson" /></div>,
});

/** Loads the chapter's full questions (usually already prefetched by the chapter screen), then shows the lesson. */
function LessonLoader(props: Omit<React.ComponentProps<typeof Lesson>, 'questions'>) {
  const { questions, error, retry } = useChapterQuestions(props.lesson.chapterId);
  if (questions) return <Lesson {...props} questions={questions} />;
  return (
    <div className="onboard">
      <div className="center-col">
        {error ? (
          <>
            <p className="loading-text">Couldn&apos;t load the questions. Check your connection.</p>
            <Btn variant="primary" onClick={retry}>Try again</Btn>
            <button className="link-btn" onClick={props.onExit}>Back</button>
          </>
        ) : (
          <Spinner label="Loading questions" />
        )}
      </div>
    </div>
  );
}

type Screen =
  | { v: 'home' }
  | { v: 'chapter'; id: string }
  | { v: 'play'; lesson: L }
  | { v: 'learn'; lesson: LearnLesson }
  | { v: 'exam'; chapterId: string }
  | { v: 'evaluate'; chapterId: string }
  | { v: 'results'; lesson: L; r: LessonResult };

export type PanelId = 'profile' | 'settings' | 'calc' | 'rename';

export default function Game({ course: raw }: { course: Course }) {
  const course = useCourseIndex(raw);
  const g = useGame(course);
  const [screen, setScreen] = useState<Screen>({ v: 'home' });
  const [panel, setPanel] = useState<null | PanelId>(null);
  const toggleCalc = useCallback(() => setPanel((p) => (p === 'calc' ? null : 'calc')), []);
  const closeCalc = useCallback(() => setPanel((p) => (p === 'calc' ? null : p)), []);

  // /?link=CODE comes from scanning another device's QR code
  const [linkCode, setLinkCode] = useState<string | null>(null);
  const [linkErr, setLinkErr] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    const c = cleanCode(url.searchParams.get('link') ?? '');
    if (!url.searchParams.has('link')) return;
    url.searchParams.delete('link');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    if (c.length === 6) setLinkCode(c);
  }, []);
  const confirmSwitch = async () => {
    if (!linkCode) return;
    setLinking(true);
    const err = await g.linkDevice(linkCode);
    setLinking(false);
    if (err) setLinkErr(err); else { setLinkCode(null); setScreen({ v: 'home' }); }
  };

  // a message from the site owner: show it as a browser alert once, then (if asked) offer a rename
  const { notice, ackNotice, mustRename } = g;
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => { window.alert(notice); ackNotice(); if (mustRename) setPanel('rename'); }, 400);
    return () => clearTimeout(id);
  }, [notice, ackNotice, mustRename]);
  useEffect(() => { if (mustRename && !notice) setPanel((p) => p ?? 'rename'); }, [mustRename, notice]);
  useEffect(() => { if (!g.profile) setScreen({ v: 'home' }); }, [g.profile]);
  // Evaluate progress used to be kept only in this browser ("quest-mastery-<chapter>"). Move it into the signed-in
  // account once, merged topic by topic with what the account already has, so it syncs to every device.
  const { ready, profile, update } = g;
  useEffect(() => {
    if (!ready || !profile) return;
    const found: [string, MasteryState][] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith('quest-mastery-')) continue;
        const m = cleanMastery(JSON.parse(localStorage.getItem(k) || 'null'));
        if (m && m.answered > 0) found.push([k.slice('quest-mastery-'.length), m]);
      }
    } catch { /* storage unavailable: nothing to move */ }
    if (!found.length) return;
    update((s) => {
      const mastery = { ...s.mastery };
      for (const [ch, m] of found) { const mm = mergeMastery(mastery[ch], m); if (mm) mastery[ch] = mm; }
      return { ...s, mastery };
    });
    try { for (const [ch] of found) localStorage.removeItem(`quest-mastery-${ch}`); } catch { /* noop */ }
  }, [ready, profile, update]);

  // Keep a copy of Evaluate mastery on this device (per username), so a weekly season reset, which empties the
  // account, doesn't erase it: after a reset, the copy is merged back into the new week's account.
  const keepKey = profile ? `quest-keep-mastery:${profile.name.toLowerCase()}` : null;
  const restored = useRef('');
  useEffect(() => {
    if (!ready || !keepKey || restored.current === keepKey) return;
    restored.current = keepKey;
    let kept: Record<string, MasteryState> = {};
    try { kept = cleanMasteryMap(JSON.parse(localStorage.getItem(keepKey) || 'null')); } catch { /* nothing kept */ }
    if (!Object.keys(kept).length) return;
    update((s) => {
      let changed = false;
      const mastery = { ...s.mastery };
      for (const [ch, m] of Object.entries(kept)) {
        const mm = mergeMastery(mastery[ch], m);
        if (mm && !sameMastery(mm, mastery[ch])) { mastery[ch] = mm; changed = true; }
      }
      return changed ? { ...s, mastery } : s;
    });
  }, [ready, keepKey, update]);
  const mastery = g.state.mastery;
  useEffect(() => {
    if (!ready || !keepKey || restored.current !== keepKey) return;
    if (!Object.values(mastery).some((m) => m.answered > 0 || m.epoch > 0)) return;
    try { localStorage.setItem(keepKey, JSON.stringify(mastery)); } catch { /* storage full or blocked */ }
  }, [ready, keepKey, mastery]);

  // the calculator belongs to the screen it was opened on: leaving that screen (quitting or finishing a
  // lesson, going home…) closes it. Its numbers are kept for next time.
  useEffect(() => { closeCalc(); }, [screen, closeCalc]);
  // ---- browser Back/Forward ----
  // Screens live in React state, not in the URL, so without this the browser's Back button left the site. Each level
  // (home → chapter → lesson/results) gets a history entry; Back goes up one level (a lesson goes back to its
  // chapter, so a finished set's results are never recorded twice).
  const depthOf = (s: Screen) => (s.v === 'home' ? 0 : s.v === 'chapter' ? 1 : 2);
  const chapterOf = (s: Screen) => (s.v === 'home' ? undefined : s.v === 'chapter' ? s.id : s.v === 'exam' || s.v === 'evaluate' ? s.chapterId : s.lesson.chapterId);
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const skipPops = useRef(0);
  useEffect(() => {
    window.history.replaceState({ ...(window.history.state ?? {}), appDepth: 0 }, '');
    const onPop = (e: PopStateEvent) => {
      if (skipPops.current > 0) { skipPops.current--; return; } // our own history.go() from in-app navigation
      const depth = typeof e.state?.appDepth === 'number' ? e.state.appDepth : 0;
      const chapterId = chapterOf(screenRef.current) ?? e.state?.chapterId;
      setScreen(depth >= 1 && chapterId ? { v: 'chapter', id: chapterId } : { v: 'home' });
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const go = (s: Screen) => {
    const from = depthOf(screenRef.current), to = depthOf(s);
    if (to > from) {
      for (let d = from + 1; d <= to; d++) window.history.pushState({ appDepth: d, chapterId: chapterOf(s) }, '');
    } else if (to < from) {
      // keep the browser's history in step, but never step back past the app's own first entry
      const steps = Math.min(from - to, typeof window.history.state?.appDepth === 'number' ? window.history.state.appDepth : 0);
      if (steps > 0) { skipPops.current++; window.history.go(-steps); }
    }
    setScreen(s);
    window.scrollTo({ top: 0 });
  };
  const play = (lesson: L) => go({ v: 'play', lesson });
  const back = (lesson: L) => go({ v: 'chapter', id: lesson.chapterId });

  /** Questions available for an ad-hoc lesson from one part of a chapter: all of them, or only the missed ones. */
  const quickPool = (chapterId: string, mode: 'mix' | 'review', part: string) => {
    const ch = course.chapterMap[chapterId];
    if (!ch) return [];
    const inPart = ch.questionKeys.filter((k) => !part || course.questions[k].part === part);
    return mode === 'review' ? inPart.filter((k) => g.state.missed.includes(k)) : inPart;
  };
  /** Ad-hoc lessons built from one part of a chapter: random mix or "review mistakes". */
  const quick = (chapterId: string, mode: 'mix' | 'review', part: string) => {
    const keys = shuffle(quickPool(chapterId, mode, part)).slice(0, course.quickPracticeSize);
    if (!keys.length) return;
    const label = course.parts.length > 1 ? course.parts.find((p) => p.id === part)?.label : '';
    play({
      id: `${mode}:${chapterId}:${part}:${Date.now()}`,
      chapterId,
      title: `${mode === 'review' ? 'Review mistakes' : 'Quick practice'}${label ? ` · ${label} questions` : ''}`,
      kind: 'quiz',
      questionKeys: keys,
      difficulty: Object.keys(course.difficulties)[1] ?? Object.keys(course.difficulties)[0],
    });
  };

  /** "Try again" on the results screen. Null when there is nothing left to retry (a review whose mistakes are all fixed). */
  const retryFor = (l: L): (() => void) | null => {
    if (course.lessonMap[l.id]) return () => play(l);
    const [kind, , part = ''] = l.id.split(':');
    const mode = kind === 'review' ? 'review' : 'mix';
    return quickPool(l.chapterId, mode, part).length ? () => quick(l.chapterId, mode, part) : null;
  };

  if (!g.ready || (g.auth === 'loading' && !g.profile)) {
    return (
      <div className="onboard">
        <Spinner />
      </div>
    );
  }

  return (
    <CourseProvider value={course}>
      <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        {!g.profile ? (
          <Onboarding
            wiped={g.auth === 'wiped'}
            initialCode={linkCode}
            // once signed in here, the scanned code is used up: don't offer it again as an account switch
            register={async (n) => { const e = await g.register(n); if (!e) setLinkCode(null); return e; }}
            linkDevice={async (c) => { const e = await g.linkDevice(c); if (!e) setLinkCode(null); return e; }}
          />
        ) : (
          <div className="app">
            {(screen.v === 'home' || screen.v === 'chapter') && (
              <TopBar g={g} openPanel={setPanel} onHome={() => go({ v: 'home' })} />
            )}
            <AnimatePresence mode="wait">
              {screen.v === 'home' && (
                <m.div key="home" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
                  <Home g={g} onOpen={(id) => go({ v: 'chapter', id })} />
                </m.div>
              )}
              {screen.v === 'chapter' && (
                <m.div key={'c' + screen.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
                  <ChapterView g={g} chapter={course.chapterMap[screen.id]} onBack={() => go({ v: 'home' })} onPlay={play} onQuick={(m, part) => quick(screen.id, m, part)} onLearn={(lesson) => go({ v: 'learn', lesson })} onExam={() => go({ v: 'exam', chapterId: screen.id })} onEvaluate={() => go({ v: 'evaluate', chapterId: screen.id })} />
                </m.div>
              )}
              {screen.v === 'evaluate' && course.chapterMap[screen.chapterId] && (
                <m.div key={'v' + screen.chapterId} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
                  <EvaluateLoader g={g} chapter={course.chapterMap[screen.chapterId]} onExit={() => go({ v: 'chapter', id: screen.chapterId })} openCalc={toggleCalc} />
                </m.div>
              )}
              {screen.v === 'exam' && course.chapterMap[screen.chapterId]?.exam && (
                <m.div key={'e' + screen.chapterId} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
                  <ExamLoader g={g} chapter={course.chapterMap[screen.chapterId]} onExit={() => go({ v: 'chapter', id: screen.chapterId })} openCalc={toggleCalc} />
                </m.div>
              )}
              {screen.v === 'play' && (
                <m.div key={'p' + screen.lesson.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
                  {screen.lesson.kind === 'match' ? (
                    <Match g={g} lesson={screen.lesson} onExit={() => back(screen.lesson)} onFinish={(r) => go({ v: 'results', lesson: screen.lesson, r })} />
                  ) : (
                    <LessonLoader g={g} lesson={screen.lesson} onExit={() => back(screen.lesson)} onFinish={(r) => go({ v: 'results', lesson: screen.lesson, r })} openCalc={toggleCalc} />
                  )}
                </m.div>
              )}
              {screen.v === 'learn' && course.chapterMap[screen.lesson.chapterId] && (
                <m.div key={'l' + screen.lesson.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
                  <LearnScreen
                    g={g}
                    chapter={course.chapterMap[screen.lesson.chapterId]}
                    lesson={screen.lesson}
                    lessons={learnLessons(screen.lesson.chapterId)}
                    onExit={() => go({ v: 'chapter', id: screen.lesson.chapterId })}
                    onOpen={(lesson) => go({ v: 'learn', lesson })}
                    openCalc={course.calculator ? toggleCalc : undefined}
                  />
                </m.div>
              )}
              {screen.v === 'results' && (
                <m.div key="res" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <Results
                    g={g}
                    lesson={screen.lesson}
                    r={screen.r}
                    nextId={course.nextLessonId(screen.lesson.id)}
                    onBack={() => back(screen.lesson)}
                    onRetry={retryFor(screen.lesson)}
                    onNext={(id) => play(course.lessonMap[id])}
                  />
                </m.div>
              )}
            </AnimatePresence>

            <ProfilePanel open={panel === 'profile'} onClose={() => setPanel(null)} g={g} onRename={() => setPanel('rename')} />
            <RenamePanel open={panel === 'rename'} onClose={() => setPanel(null)} g={g} required={g.mustRename} />
            <SettingsPanel open={panel === 'settings'} onClose={() => setPanel(null)} g={g} />
            {course.calculator && <CalcDock open={panel === 'calc'} onClose={closeCalc} />}
            <Modal open={!!linkCode} onClose={() => { setLinkCode(null); setLinkErr(null); }} title="Switch account?">
              <div className="stack">
                <p>You scanned a sign-in code ({linkCode ? formatCode(linkCode) : ''}). This device is signed in as <b>{g.profile.name}</b>. Switch it to the account that made the code?</p>
                <p className="muted small">{g.profile.name}’s progress stays saved, but this device will only get back into it with a code from a device still signed in as {g.profile.name}.</p>
                {linkErr && <p className="small bad-text">{linkErr}</p>}
                <Btn variant="primary" block onClick={confirmSwitch} disabled={linking}>{linking ? 'Switching…' : 'Switch account'}</Btn>
                <Btn variant="ghost" block onClick={() => { setLinkCode(null); setLinkErr(null); }}>Keep {g.profile.name}</Btn>
              </div>
            </Modal>
          </div>
        )}
      </MotionConfig>
      </LazyMotion>
    </CourseProvider>
  );
}
