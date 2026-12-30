"use client";

/**
 * @notice Per-agent install tabs: one snippet per host agent, with the target file or command and a copy button.
 * @author moayaan.eth
 */
import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { installs } from "@/lib/content";
import { CopyButton } from "./copy-button";

const PANEL_ID = "install-panel";

export function InstallTabs() {
  const [activeId, setActiveId] = useState(installs[0].id);
  const active = installs.find((item) => item.id === activeId) ?? installs[0];
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const current = installs.findIndex((item) => item.id === activeId);
    let next = current;
    if (event.key === "ArrowRight") next = (current + 1) % installs.length;
    else if (event.key === "ArrowLeft") next = (current - 1 + installs.length) % installs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = installs.length - 1;
    else return;
    event.preventDefault();
    setActiveId(installs[next].id);
    tabRefs.current[next]?.focus();
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label="Choose your agent"
        onKeyDown={handleKeyDown}
        className="flex flex-wrap gap-2"
      >
        {installs.map((item, index) => {
          const selected = item.id === activeId;
          return (
            <button
              key={item.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`tab-${item.id}`}
              aria-selected={selected}
              aria-controls={PANEL_ID}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveId(item.id)}
              className={
                selected
                  ? "cursor-pointer rounded-lg border border-ink bg-ink px-3.5 py-1.5 text-sm text-paper"
                  : "cursor-pointer rounded-lg border border-rule bg-paper px-3.5 py-1.5 text-sm text-ink-2 transition-colors hover:border-ink hover:text-ink"
              }
            >
              {item.name}
            </button>
          );
        })}
      </div>

      <div
        id={PANEL_ID}
        role="tabpanel"
        aria-labelledby={`tab-${active.id}`}
        className="mt-4 overflow-hidden rounded-xl border border-ink/10 bg-ink text-paper"
      >
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3">
          <span className="font-mono text-xs text-paper/60">{active.target}</span>
          <CopyButton text={active.code} tone="dark" />
        </div>
        <pre className="overflow-x-auto px-5 py-5 font-mono text-[13px] leading-6 text-paper/90">
          <code>{active.code}</code>
        </pre>
      </div>

      <p className="mt-3 text-sm text-ink-3">{active.note}</p>
    </div>
  );
}
