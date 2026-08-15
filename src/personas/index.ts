import type { Persona } from "./types.js";
import { methodologist } from "./methodologist.js";
import { domainExpert } from "./domain-expert.js";
import { skeptic } from "./skeptic.js";
import { reproducibilityAuditor } from "./reproducibility.js";
import { metaReviewer } from "./meta-reviewer.js";

/** All reviewer personas in pipeline order: 4 reviewers + 1 meta-reviewer. */
export const personas: Persona[] = [
  methodologist,
  domainExpert,
  skeptic,
  reproducibilityAuditor,
  metaReviewer,
];

/** Personas that produce findings (excludes the meta-reviewer). */
export const reviewerPersonas: Persona[] = personas.filter(
  (p) => p.id !== "meta-reviewer"
);

const byId = new Map(personas.map((p) => [p.id, p]));

/** Look up a persona by id. Returns undefined for unknown ids. */
export function getPersona(id: string): Persona | undefined {
  return byId.get(id);
}

/** Valid persona ids, e.g. ["methodologist", "domain-expert", ...]. */
export const personaIds: string[] = personas.map((p) => p.id);
