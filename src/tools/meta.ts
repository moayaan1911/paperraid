import { metaReviewer } from "../personas/meta-reviewer.js";

/**
 * The meta-review rubric: the meta-reviewer's instruction block and
 * checklist, handed to the host agent when it is time for the final verdict.
 */
export const metaRubric = {
  label: metaReviewer.label,
  role: metaReviewer.role,
  instruction: metaReviewer.instruction,
  checklist: metaReviewer.checklist,
};
