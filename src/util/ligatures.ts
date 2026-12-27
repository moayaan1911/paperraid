/**
 * @notice Shared typographic ligature map used when normalising PDF and LaTeX text.
 * @author moayaan.eth
 */

/**
 * Ligature code points and their ASCII expansion.
 */
export const LIGATURES: Record<string, string> = {
  "\uFB00": "ff",
  "\uFB01": "fi",
  "\uFB02": "fl",
  "\uFB03": "ffi",
  "\uFB04": "ffl",
  "\uFB05": "st",
  "\uFB06": "st",
};
