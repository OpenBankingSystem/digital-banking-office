import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';

interface PagePanelProps {
  title: ReactNode;
  onBack: () => void;
  children: ReactNode;
  busy?: boolean;
  className?: string;
  backLabel?: string;
}

/** Full-page workspace for a form or detail; the office navigation stays available. */
export function PagePanel({ title, onBack, children, busy = false, className = '', backLabel }: PagePanelProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <section className={`min-w-0 space-y-6 ${className}`}>
    <header className="flex flex-wrap items-start gap-4 border-b border-slate-100 pb-5">
      <button type="button" disabled={busy} onClick={onBack}
        className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />{backLabel || 'Назад'}
      </button>
      <h2 ref={heading} tabIndex={-1} className="min-w-0 flex-1 text-xl font-bold text-slate-900 outline-none">{title}</h2>
    </header>
    {children}
  </section>;
}
