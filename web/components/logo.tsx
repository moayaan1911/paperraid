/**
 * @notice PaperRaid wordmark icon: a sheet of paper with a folded corner and a burnt orange check, drawn inline so it stays crisp at any size.
 * @author moayaan.eth
 */
export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="14" fill="#141413" />
      <path d="M20 10h14l9 9v31a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4V14a4 4 0 0 1 4-4z" fill="#f7f4ee" />
      <path d="M34 10l9 9h-9v-9z" fill="#c9c0ab" />
      <path d="M22 28h16M22 34h16M22 40h9" stroke="#9a917c" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M24 47l5 5 12-13"
        fill="none"
        stroke="#c2410c"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
