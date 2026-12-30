/**
 * @notice The idea-stage check: measures which terms of the idea paragraph appear in the closest prior works and which appear in none of them, so the host agent can state the remaining gap in words. Lexical only, never a novelty score.
 * @author moayaan.eth
 */
import type { IdeaCheck } from "../types/session.js";

/** Most idea terms the check reports on. */
export const MAX_IDEA_CHECK_TERMS = 12;

/**
 * One work the check compares the idea terms against.
 */
export interface IdeaCheckRow {
  title: string;
  abstract?: string;
}

function tokensOf(text: string): string[] {
  return (
    text
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .match(/[a-z0-9]+/g) ?? []
  );
}

/**
 * Compare the idea terms against the titles and abstracts of the closest prior works.
 *
 * @param terms Idea terms in the order searchTerms returned them.
 * @param rows The closest prior works, title and abstract only.
 * @returns The covered terms, the gap terms and a plain note. Lexical match only.
 */
export function computeIdeaCheck(terms: string[], rows: IdeaCheckRow[]): IdeaCheck {
  const ideaTerms = terms.slice(0, MAX_IDEA_CHECK_TERMS);
  const haystack = new Set<string>();
  for (const row of rows) {
    for (const token of tokensOf(`${row.title} ${row.abstract ?? ""}`)) haystack.add(token);
  }
  const covered = ideaTerms.filter((term) => haystack.has(term));
  const gap = ideaTerms.filter((term) => !haystack.has(term));
  let note: string;
  if (rows.length === 0) {
    note = "idea check: no prior-work rows to compare against (run find_prior_work first)";
  } else {
    const gapText = gap.length > 0 ? gap.join(", ") : "none";
    note = `idea check: ${covered.length} of ${ideaTerms.length} idea terms appear in at least one of the ${rows.length} closest works; terms in none of them: ${gapText}. Lexical match only: read the abstracts and state the gap in words, this is not a novelty score.`;
  }
  return { idea_terms: ideaTerms, covered_terms: covered, gap_terms: gap, rows_checked: rows.length, note };
}
