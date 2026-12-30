"use client";

/**
 * @notice Copy to clipboard button used on install commands and code blocks.
 * @author moayaan.eth
 */
import { useEffect, useRef, useState } from "react";

export function CopyButton({ text, tone = "light" }: { text: string; tone?: "light" | "dark" }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  const base =
    "shrink-0 cursor-pointer rounded-md border px-2.5 py-1 font-mono text-[11px] uppercase tracking-widest transition-colors";
  const styles =
    tone === "dark"
      ? "border-white/20 text-paper/80 hover:border-white/50 hover:text-paper"
      : "border-rule bg-paper text-ink-2 hover:border-ink hover:text-ink";

  return (
    <button type="button" onClick={handleCopy} aria-label={copied ? "Copied" : "Copy to clipboard"} className={`${base} ${styles}`}>
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
