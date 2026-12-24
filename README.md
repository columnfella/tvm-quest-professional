# Finance Practice — Professional Edition

> **About this repository:** this is my own project. I built it on my personal GitHub account and migrated it here, to my professional account, with its full commit history (original dates and messages). — Saadeddine El Hajjaji
>
> **Course content is left out on purpose:** the question banks, lessons and exam material belong to the course, so they were removed from every commit. The commits, their messages and dates are unchanged. What you see here is the software: engine, UI, API, tooling and tests. It needs your own content files to run (format: [content/README.md](content/README.md)).

A clean, distraction-free study app for any multiple-choice course. This is the **professional version** of
[TVM Quest](https://github.com/columnfella/tvm-quest): the same course content, lessons and calculator, without the
game mechanics or playful styling.

It ships with FIN 3301 (Ch. 1, 2, 5, 6, 7): 464 questions, including the full Black Book banks for Ch. 5 (TVM) and
Ch. 7 (stock valuation) plus Black Book Ch. 6 homework exercises. It's built with Next.js 15, React 19 and TypeScript.

## How it differs from TVM Quest

| Removed | Replaced by |
| --- | --- |
| XP, coins, levels, streaks, combos, daily goal | Plain statistics: sets completed, questions answered, accuracy, questions to review |
| Stars, vault openings, level-up screens, confetti, sound effects | A results summary: score, first-attempt accuracy, retries, time and best score |
| Badges and the weekly leaderboard / podium / player profiles | Nothing (no public ranking) |
| Weekly wipe of every account | Accounts and progress are kept until the user resets them |
| Hints that cost coins | A free **Show formula** button |
| "The Wolf" coach, emoji avatars, 3D icons, ticker, sparklines | Initials avatar, plain typography |
| Lilita One / Nunito, chunky outlines, slanted glossy buttons, chart-grid background | Inter + JetBrains Mono, neutral greys with one navy accent, light and dark themes |
| "Match games" with speed bonuses | **Term matching** exercises (no timer) |

## Run it locally

```bash
npm install
npm run dev        # http://localhost:3000
```

With no environment variables set, the backend stores data in `.data/db.json` (git-ignored).

## Deploy (Vercel + Upstash Redis, both free)

See **[DEPLOY.md](DEPLOY.md)** for the step-by-step guide. In short: import the repo on Vercel, add **Upstash for Redis** from the Storage tab, redeploy.

## Backend

- **Accounts:** users type a display name (3–16 letters, numbers or `_`; profanity is blocked in `lib/username.ts`).
  There are no passwords: the server returns a secret token that the browser keeps, and that token is required to save progress.
- **Database:** one Redis hash per course: `<course id>:users` → `{ lowercase username: JSON record }`. Nothing expires.
- **API** (`app/api/*`): `POST /register`, `POST /me`, `POST /sync`, `POST /rename`, `POST /link`, `POST /link/claim`, `GET /health`.
- **Use on another device:** Account → *Use on another device* shows a one-time code and a QR code (valid 10 minutes, single use).
  The other device scans the QR or picks *Sign in with a code*. Codes avoid look-alike characters, and wrong guesses are rate-limited per IP.
- **Sync between devices** (`lib/state.ts`): each device remembers the last copy it agreed on with the server and sends only what changed since.
  The server applies that to its current copy in one atomic compare-and-set, so progress from two devices adds up instead of the last save winning.
  Checked by `npm run test:math`.

## Content

All questions, chapters and course settings are JSON files in [`content/`](content/README.md). Add a file to
`content/chapters/` and a new chapter appears; edit or replace them to run a different course. No code changes are needed.
Mistakes in the files are skipped and listed in **Settings → content warnings**.

## What's inside

- **Interactive lessons (Lessons tab):** Ch. 7 has 7 lessons (share value and holding period, zero growth and preferred stock, Gordon growth,
  CAPM and equilibrium, nonconstant growth, SGR and PVGO, FCF model). Each one goes concept → interactive model → formula → practice → summary.
  To add your own, see [`lessons/README.md`](lessons/README.md). The maths is checked with `npm run test:math`.
- **Chapters:** pick any chapter, then the **Conceptual** or **Practice** tab. Every set is open.
- **Formula sheet:** every chapter has a page with all of its formulas and key terms.
- **Practice:** 10 random questions from the chapter. **Review incorrect:** only the questions you got wrong.
- **Term matching:** generated from each chapter's term/formula pairs.
- **Learning aids:** explanations after each answer, formula hints, incorrect answers repeat at the end of the set, and a built-in
  calculator that floats beside the question (drag it by its header) and can drop its result into a lesson's answer box:
  a full on-screen **BA II Plus** (same keys, 2ND functions and worksheets: TVM, AMORT, CF/NPV/IRR, BOND, DEPR, DATE, ICONV, STAT,
  Δ%, BRKEVN, PROFIT, MEM, FORMAT), plus basic expressions, a quick TVM form and a cash-flow worksheet.

## Project map

| Path | What |
| --- | --- |
| `content/` | Course + chapter JSON (see content/README.md) |
| `lib/content.ts` | Loads and validates the content (server) |
| `lib/course.ts` | Course types and client helpers |
| `lib/state.ts` | Progress state shape and the cross-device sync algorithm (diff / apply / merge) |
| `lib/store.ts` | Progress hook: saving and syncing with the server |
| `lib/db.ts` | Storage: Upstash Redis REST, or a local JSON file |
| `lib/username.ts` | Name rules and profanity filter |
| `app/api/` | Register, me, sync, rename, link routes |
| `lib/tvm.ts` | TVM solver used by the calculator |
| `lib/calc.ts`, `components/Calc.tsx` | Calculator dock: safe expression evaluator, NPV/IRR, and the Basic / TVM / Cash flows UI |
| `lib/ba2.ts`, `components/BA2.tsx` | BA II Plus emulator: keystroke engine and keypad (checked by `scripts/check-ba2.ts`) |
| `components/` | Chapter list, chapter view, question screen, term matching, results, panels |

## Credits

- Questions: course slides, cheat sheets, Black Book Ch. 5 and Ch. 7, Black Book Ch. 6 homework, FIN 3301 mock midterm, bond practice set.
- UI icons: [Lucide](https://lucide.dev) (ISC).
- The chapter icon files kept in `public/assets/` (not shown in this edition) are from [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT).
- Fonts: Inter and JetBrains Mono (Google Fonts, OFL).

## License

Copyright © 2026 Saadeddine El Hajjaji. **All rights reserved.** You can read the code here, but using, copying, changing or selling it needs my written permission. See [LICENSE](LICENSE). Third-party parts keep their own licenses.
