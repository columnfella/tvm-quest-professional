// Course types shared by the server loader (lib/content.ts) and the client.
// The loader turns the JSON files in /content into one `Course` object; nothing here is course-specific.
'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type Difficulty = { label: string; xp: number; color: string };
export type Hint = { title: string; lines: string[]; topics: string[] };
/** A box in a key-concept diagram. Text may use **bold** and \( TeX \). tone colours it like a ticker. */
export type DiagramNode = { label: string; sub: string; tone: '' | 'up' | 'down' | 'gold' | 'info' };
/** Visual summaries for picture memory: comparison table, priority ladder, nested sets, flow, decision branch, equation. */
export type Diagram =
  | { kind: 'compare'; title: string; note: string; cols: string[]; rows: string[][] }
  | { kind: 'ladder' | 'nest' | 'flow'; title: string; note: string; steps: DiagramNode[] }
  | { kind: 'branch'; title: string; note: string; root: DiagramNode; children: DiagramNode[] }
  | { kind: 'equation'; title: string; note: string; parts: DiagramNode[]; ops: string[] };
export type Concept = { title: string; intro: string; points: string[]; diagrams: Diagram[] }; // key-concepts review cards
/** Exam mode: `count` random questions from each group (by question key), shown in group order. minutes 0 = untimed. */
export type Exam = { title: string; blurb: string; minutes: number; groups: { label: string; count: number; weight: number; priority: number; keys: string[] }[] }; // weight: share of the Evaluate score (default = count); priority: how often Evaluate picks it (default 1)
/** Quiz guide: coverage, homework map and a review checklist. Strings may use **bold** and \( TeX \). */
export type QuizAction = { kind: 'learn' | 'section' | 'exam' | 'review' | 'sheet' | 'concepts'; target: string };
export type QuizStep = { id: string; title: string; detail: string; action: QuizAction | null };
export type QuizPrep = {
  title: string;
  format: string;
  covers: string[];
  skip: string[];
  lowPriority: string[];
  homework: { topic: string; required: string; optional: string }[];
  skipLearn: string[]; // Learn lesson slugs that aren't on the quiz
  steps: QuizStep[];
};
export type Pair = { left: string; right: string };
export type Part = { id: string; label: string; tagline: string; icon: string }; // e.g. Conceptual / Practice
// photo: show the image in a round frame; cutout: a transparent PNG/WebP of a person that rises from the corner; neither: emoji + drawn suit
export type Coach = { name: string; image: string; lines: string[]; photo: boolean; cutout: boolean };

export type Question = {
  key: string; // globally unique: `${chapterId}/${id}`
  id: string;
  chapterId: string;
  section: string;
  difficulty: string; // a key of course.difficulties
  topic: string;
  question: string; // plain text; ``` fences mark preformatted blocks (tables)
  choices: string[];
  answer: number; // index into choices
  explanation: string;
  source: string;
  hint: Hint | null;
  shuffle: boolean;
  part: string; // id of the part (from its section) // shuffle choice order when shown (auto-skipped for "a and c"/"all of the above" style choices)
};

/** What the page ships for every question (enough for counts, filters and hint matching). */
export type QuestionMeta = Pick<Question, 'key' | 'chapterId' | 'section' | 'difficulty' | 'topic' | 'part'>;

export type Lesson = {
  id: string;
  chapterId: string;
  title: string;
  kind: 'quiz' | 'match';
  questionKeys: string[];
  difficulty: string;
  pairCount?: number; // match lessons
};

export type Section = { id: string; name: string; blurb: string; part: string; lessons: Lesson[] };

export type Chapter = {
  id: string;
  number: number | null;
  title: string;
  tagline: string;
  icon: string;
  color: string;
  calculator: boolean;
  pairs: Pair[];
  pairsTitle: string;
  pairsMono: boolean;
  hints: Hint[];
  concepts: Concept[];
  exam: Exam | null;
  quiz: QuizPrep | null;
  sections: Section[];
  questionKeys: string[];
};

export type Course = {
  id: string;
  title: string;
  subtitle: string;
  tagline: string;
  mascot: string;
  lessonSize: number;
  quickPracticeSize: number;
  calculator: boolean;
  difficulties: Record<string, Difficulty>;
  parts: Part[]; // always at least one
  credits: string;
  coach: Coach | null; // optional pop-up character with encouragement lines
  chapters: Chapter[];
  questions: Record<string, QuestionMeta>; // full text/choices load per chapter: loadChapter()
  issues: string[]; // content problems found while loading (shown in Settings)
};

// ---------- client helpers ----------
export type CourseIndex = Course & {
  lessonMap: Record<string, Lesson>;
  chapterMap: Record<string, Chapter>;
  allLessons: Lesson[];
  diff: (key: string) => Difficulty;
  hintFor: (q: QuestionMeta & { hint?: Hint | null }) => Hint | null;
  nextLessonId: (id: string) => string | null;
};

const CourseCtx = createContext<CourseIndex | null>(null);
export const CourseProvider = CourseCtx.Provider;

export function useCourse(): CourseIndex {
  const c = useContext(CourseCtx);
  if (!c) throw new Error('useCourse must be used inside <CourseProvider>');
  return c;
}

export function useCourseIndex(course: Course): CourseIndex {
  return useMemo(() => {
    const allLessons = course.chapters.flatMap((c) => c.sections.flatMap((s) => s.lessons));
    const lessonMap = Object.fromEntries(allLessons.map((l) => [l.id, l]));
    const chapterMap = Object.fromEntries(course.chapters.map((c) => [c.id, c]));
    const firstDiff = Object.values(course.difficulties)[0];
    return {
      ...course,
      allLessons,
      lessonMap,
      chapterMap,
      diff: (key) => course.difficulties[key] ?? firstDiff,
      hintFor: (q) => {
        if (q.hint) return q.hint;
        const hints = chapterMap[q.chapterId]?.hints ?? [];
        const t = `${q.topic} ${q.section}`.toLowerCase();
        return hints.find((h) => h.topics.some((k) => k !== '*' && t.includes(k.toLowerCase()))) ?? hints.find((h) => h.topics.includes('*')) ?? null;
      },
      nextLessonId: (id) => {
        const l = lessonMap[id];
        if (!l) return null;
        const seq = chapterMap[l.chapterId].sections.flatMap((s) => s.lessons);
        return seq[seq.indexOf(l) + 1]?.id ?? null;
      },
    };
  }, [course]);
}

// ---- full questions, loaded per chapter from /api/chapter/<id> (a static, CDN-cached JSON file) ----
const chapterCache = new Map<string, Promise<Record<string, Question>>>();

export function loadChapter(id: string): Promise<Record<string, Question>> {
  let p = chapterCache.get(id);
  if (!p) {
    p = fetch(`/api/chapter/${encodeURIComponent(id)}`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<Record<string, Question>>; })
      .catch((e) => { chapterCache.delete(id); throw e; });
    chapterCache.set(id, p);
  }
  return p;
}

export function useChapterQuestions(id: string) {
  const [state, setState] = useState<{ questions: Record<string, Question> | null; error: boolean }>({ questions: null, error: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setState({ questions: null, error: false });
    loadChapter(id).then((q) => alive && setState({ questions: q, error: false })).catch(() => alive && setState({ questions: null, error: true }));
    return () => { alive = false; };
  }, [id, attempt]);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return { ...state, retry };
}

export function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}
