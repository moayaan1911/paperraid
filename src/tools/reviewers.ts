import { getPersona, personaIds } from "../personas/index.js";
import type { Persona } from "../personas/types.js";

export type ReviewerLookup =
  | { ok: true; persona: Persona }
  | { ok: false; error: string };

/**
 * Resolve a persona id for the get_reviewer tool.
 * Returns a structured error for unknown ids so the host agent can self-correct.
 */
export function getReviewerPayload(id: string): ReviewerLookup {
  const persona = getPersona(id);
  if (!persona) {
    return {
      ok: false,
      error: `Unknown persona "${id}". Valid personas: ${personaIds.join(", ")}`,
    };
  }
  return { ok: true, persona };
}
