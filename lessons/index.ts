// Registry of interactive lessons, grouped by chapter id (the chapter JSON file name without .json,
// or its "id" field). Only this metadata ships with the page; each lesson's code loads when it is opened.
// To add a lesson: write a file exporting a LessonContent (see lessons/README.md) and list it here.
import { learnId, type LearnLesson, type LearnMeta } from '@/lib/learn';

const registry: Record<string, LearnMeta[]> = {
  '07-valuing-stocks': [
    { slug: 'what-a-share-is-worth', title: 'What is a share worth?', summary: 'Dividends, the sale price, and why your holding period doesn’t change the value.', minutes: 8, icon: 'money_bag_3d.png', load: () => import('./stocks/01-share-value') },
    { slug: 'zero-growth', title: 'Zero growth & preferred stock', summary: 'Why a dividend that lasts forever is worth a finite D / r.', minutes: 7, icon: 'coin_3d.png', load: () => import('./stocks/02-zero-growth') },
    { slug: 'constant-growth', title: 'Constant growth (Gordon)', summary: 'Growth races discounting: why r must beat g, and how sensitive the price is.', minutes: 10, icon: 'chart_increasing_3d.png', load: () => import('./stocks/03-constant-growth') },
    { slug: 'risk-and-return', title: 'Risk, required return & price', summary: 'Beta sets the required return; the market trades until expected = required.', minutes: 9, icon: 'high_voltage_3d.png', load: () => import('./stocks/04-risk-return') },
    { slug: 'nonconstant-growth', title: 'Nonconstant growth', summary: 'Grow the dividends, park a horizon value, discount it all back.', minutes: 11, icon: 'rocket_3d.png', load: () => import('./stocks/05-nonconstant') },
    { slug: 'growth-and-pvgo', title: 'Where growth comes from: SGR', summary: 'Payout vs retention, why g = ROE × b, growth from history, and pricing a stock from EPS (quiz Q14).', minutes: 11, icon: 'seedling_3d.png', load: () => import('./stocks/06-growth') },
    { slug: 'when-growth-adds-value', title: 'When growth adds value: PVGO', summary: 'Price = no-growth value + PVGO, and why growth only pays when ROE beats r.', minutes: 9, icon: 'chart_increasing_3d.png', load: () => import('./stocks/06b-pvgo') },
    { slug: 'fcf-model', title: 'Free cash flow model', summary: 'Value the whole firm, subtract the other claims, divide by shares.', minutes: 8, icon: 'bank_3d.png', load: () => import('./stocks/07-fcf') },
  ],
  '08-capital-budgeting': [
    { slug: 'what-is-capital-budgeting', title: 'What capital budgeting is', summary: 'The three decisions of the financial manager, and which cash flows count.', minutes: 6, icon: 'books_3d.png', load: () => import('./capbud/01-what') },
    { slug: 'npv', title: 'Net present value (NPV)', summary: 'Discount every cash flow to today and add them up: the value a project adds.', minutes: 8, icon: 'money_bag_3d.png', load: () => import('./capbud/02-npv') },
    { slug: 'npv-shortcuts', title: 'NPV shortcuts: annuities and salvage', summary: 'Level cash flows as an annuity, a salvage value as a lump sum, perpetuities.', minutes: 7, icon: 'dollar_banknote_3d.png', load: () => import('./capbud/03-npv-annuity') },
    { slug: 'payback', title: 'The payback period', summary: 'How long until the money comes back, and why that is not enough.', minutes: 6, icon: 'hourglass_done_3d.png', load: () => import('./capbud/04-payback') },
    { slug: 'discounted-payback', title: 'Discounted payback', summary: 'Payback with discounted cash flows: better, but still blind after the cutoff.', minutes: 5, icon: 'hourglass_done_3d.png', load: () => import('./capbud/05-discounted-payback') },
    { slug: 'irr', title: 'Internal rate of return (IRR)', summary: 'The rate that makes NPV zero, and the NPV profile.', minutes: 8, icon: 'chart_increasing_3d.png', load: () => import('./capbud/06-irr') },
    { slug: 'multiple-irrs', title: 'When IRR fails: multiple IRRs', summary: 'Non-conventional cash flows can have two IRRs. Use NPV.', minutes: 6, icon: 'brain_3d.png', load: () => import('./capbud/07-irr-pitfalls') },
    { slug: 'mutually-exclusive', title: 'When IRR fails: mutually exclusive projects', summary: 'Choose the higher NPV, not the higher IRR, and find the crossover rate.', minutes: 7, icon: 'trophy_3d.png', load: () => import('./capbud/08-mutually-exclusive') },
    { slug: 'profitability-index', title: 'Profitability index and choosing a rule', summary: 'Value per dollar under capital rationing, and which rule to trust.', minutes: 7, icon: 'light_bulb_3d.png', load: () => import('./capbud/09-pi') },
  ],
  '09-cost-of-capital': [
    { slug: 'what-is-cost-of-capital', title: 'What the cost of capital is', summary: 'Why money is not free, the hurdle rate, and the idea of the WACC.', minutes: 5, icon: 'bank_3d.png', load: () => import('./wacc/01-what') },
    { slug: 'cost-of-debt', title: 'Cost of debt', summary: 'The yield to maturity, then the tax shield: kd(1 − T).', minutes: 6, icon: 'coin_3d.png', load: () => import('./wacc/02-debt') },
    { slug: 'cost-of-preferred', title: 'Cost of preferred stock', summary: 'Dividend ÷ net price, and why flotation costs raise it.', minutes: 5, icon: 'money_bag_3d.png', load: () => import('./wacc/03-preferred') },
    { slug: 'cost-of-equity-ddm', title: 'Cost of equity: dividend growth', summary: 'Retained earnings vs new stock with flotation costs.', minutes: 7, icon: 'seedling_3d.png', load: () => import('./wacc/04-equity-ddm') },
    { slug: 'cost-of-equity-capm', title: 'Cost of equity: CAPM and beta', summary: 'The risk-free rate plus beta times the equity risk premium.', minutes: 7, icon: 'high_voltage_3d.png', load: () => import('./wacc/05-capm') },
    { slug: 'capital-structure-weights', title: 'Capital-structure weights', summary: 'How much of each source: book vs market values.', minutes: 5, icon: 'abacus_3d.png', load: () => import('./wacc/06-weights') },
    { slug: 'wacc', title: 'Putting it together: the WACC', summary: 'Multiply and add, and what the WACC is used for.', minutes: 8, icon: 'crown_3d.png', load: () => import('./wacc/07-wacc') },
  ],
};

const cache: Record<string, LearnLesson[]> = {};

/** Interactive lessons of a chapter, in order (empty when it has none). */
export function learnLessons(chapterId: string): LearnLesson[] {
  return (cache[chapterId] ??= (registry[chapterId] ?? []).map((m) => ({ ...m, id: learnId(chapterId, m.slug), chapterId })));
}
