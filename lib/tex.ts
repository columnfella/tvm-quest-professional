// Typeset maths for the formula sheet, key concepts, term matching and hints (KaTeX, the library behind most
// maths websites). In content, \( ... \) is inline maths and a line made only of \[ ... \] is a displayed formula.
import katex from 'katex';

/** Finance variables print upright, as in textbooks: \PV → PV rather than italic P·V. */
export const MACROS: Record<string, string> = {
  '\\PV': '\\text{PV}', '\\FV': '\\text{FV}', '\\PMT': '\\text{PMT}', '\\EAR': '\\text{EAR}', '\\APR': '\\text{APR}',
  '\\CF': '\\text{CF}', '\\FCF': '\\text{FCF}', '\\WACC': '\\text{WACC}', '\\EPS': '\\text{EPS}', '\\ROE': '\\text{ROE}',
  '\\YTM': '\\text{YTM}',
};

const cache = new Map<string, string>();
/** HTML for one formula. Bad LaTeX shows in red instead of breaking the page (strict = throw, for tests). */
export function renderTex(src: string, display: boolean, strict = false): string {
  const key = `${display ? 'D' : 'I'}${src}`;
  const hit = cache.get(key);
  if (hit !== undefined && !strict) return hit;
  const html = katex.renderToString(src, { displayMode: display, throwOnError: strict, macros: { ...MACROS }, strict: 'ignore' });
  if (!strict) cache.set(key, html);
  return html;
}

type Part = { text: string } | { tex: string; display: boolean };
const MATH = /\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g;

/** Splits text into plain parts and maths parts. */
export function splitTex(text: string): Part[] {
  const out: Part[] = [];
  let last = 0;
  for (const m of text.matchAll(MATH)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at) });
    out.push(m[1] !== undefined ? { tex: m[1], display: true } : { tex: m[2], display: false });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/** True when the whole line is one displayed formula. */
export const isDisplayLine = (line: string) => /^\s*\\\[[\s\S]*\\\]\s*$/.test(line);
