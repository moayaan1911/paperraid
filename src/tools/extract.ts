import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFParse } from "pdf-parse";

export interface ExtractedPaper {
  /** File name without extension */
  title: string;
  /** Full concatenated text of the paper */
  text: string;
  /** Number of pages */
  pages: number;
  /** Approximate word count */
  words: number;
  /** Detected section headings (academic headers) */
  sections: string[];
}

const SECTION_PATTERN =
  /^(?:\d+(?:\.\d+)*[.\s)]*\s*)?(abstract|introduction|related work|background|preliminaries|methodology|methods?|approach|system design|system architecture|architecture|design|implementation|experimental setup|experimental results|experiments?|results?|evaluation|discussion|conclusion|conclusions|future work|limitations|references|bibliography|appendix|acknowledg?ments?)$/i;

function detectSections(text: string): string[] {
  const sections: string[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length < 2 || trimmed.length > 60) continue;
    const match = SECTION_PATTERN.exec(trimmed);
    if (match) {
      const heading = match[1];
      // avoid duplicates (same heading appearing on multiple pages)
      if (!sections.some((s) => s.toLowerCase() === heading.toLowerCase())) {
        sections.push(heading.charAt(0).toUpperCase() + heading.slice(1));
      }
    }
  }
  return sections;
}

/**
 * Extract full text from a PDF file using pdf-parse v2.
 * Throws if the file cannot be read or parsed.
 */
export async function extractPaper(pdfPath: string): Promise<ExtractedPaper> {
  const data = await readFile(pdfPath);
  const parser = new PDFParse({ data });
  try {
    const result = await parser.getText();
    const text = result.text ?? "";
    return {
      title: path.basename(pdfPath, path.extname(pdfPath)),
      text,
      pages: result.total,
      words: text.split(/\s+/).filter(Boolean).length,
      sections: detectSections(text),
    };
  } finally {
    await parser.destroy();
  }
}
