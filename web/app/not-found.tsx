import Link from "next/link";
import { LogoMark } from "@/components/logo";

export const metadata = {
  title: "Page not found - PaperRaid",
};

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-screen flex-col items-center justify-center bg-paper px-5 text-center">
      <Link href="/" aria-label="PaperRaid home">
        <LogoMark className="h-10 w-10" />
      </Link>
      <p className="mt-6 font-mono text-[11px] uppercase tracking-[0.22em] text-accent">404</p>
      <h1 className="mt-3 max-w-xl text-balance font-serif text-4xl leading-tight sm:text-5xl">
        This page is not in the ledger
      </h1>
      <p className="mt-4 max-w-md text-ink-2">The page you asked for does not exist on this site.</p>
      <Link
        href="/"
        className="mt-8 cursor-pointer rounded-lg border border-ink bg-ink px-4 py-2 text-sm text-paper transition-colors hover:bg-ink-2"
      >
        Back to PaperRaid
      </Link>
    </main>
  );
}
