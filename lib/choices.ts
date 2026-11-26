// When a question's answer choices may be shuffled. One rule for lessons, exams and Evaluate, and for the content
// script (scripts/fixed-order.ts), which marks such questions "shuffle": false in the chapter files.
//
// A choice that points at OTHER choices only makes sense in the original order:
//   "All of the statements above are correct", "None of the above", "All three of the statements above must hold"
//   "Statements a and c are correct", "You would be indifferent between choices a and c", "a and b are correct"
// Choices that merely contain words like "above" or "statement" are not references and can still be shuffled:
//   "a price below its par value", "returns above those predicted by the SML", "A proxy statement", "classes A, B and C"

/** "all / none / both / neither … above|below" within one short phrase: a reference to the list of choices. */
const LIST_REF = /\b(?:all|none|both|neither|each|any)\b[^.;]{0,32}?\b(?:above|below)\b/i;
/** "Statements a and c", "choices a, b and d", "answer b": a lower-case choice letter after a word that names choices. */
const LETTER_REF = /\b[Ss]tatements?\s+[a-e]\b|\b[Cc]hoices?\s+[a-e]\b|\b[Aa]nswers?\s+[a-e]\b|\b[Oo]ptions?\s+[a-e]\b/;
/** "a and c are correct", "b, c and d are true": bare lower-case letters joined, then "is/are". */
const BARE_LETTERS = /(?<![A-Za-z])[a-e](?:\s*,\s*[a-e])*\s*,?\s*(?:and|or|&)\s+[a-e]\s+(?:is|are)\b/;

/** True when a choice refers to other choices, so the choices must keep their order. */
export function refersToChoices(choice: string): boolean {
  return LIST_REF.test(choice) || LETTER_REF.test(choice) || BARE_LETTERS.test(choice);
}

/** True / False questions also keep their order. */
const isTrueFalse = (choices: string[]) => choices.length === 2 && choices.every((c) => /^(true|false)$/i.test(c.trim()));

/** Whether this question's choices may be shuffled when it is shown. */
export function canShuffleChoices(q: { shuffle?: boolean; choices: string[] }): boolean {
  if (q.shuffle === false) return false;
  return !isTrueFalse(q.choices) && !q.choices.some(refersToChoices);
}
