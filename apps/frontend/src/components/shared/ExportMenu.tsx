import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ExportMenuProps {
  /** Export to Excel (CSV download). */
  onExcel: () => void;
  /** Export to PDF (print-to-PDF popup). */
  onPdf: () => void;
  /** An export is running — shows a spinner and blocks the menu. */
  busy?: boolean;
  disabled?: boolean;
}

/**
 * One "Export ▾" header button (same look as the Sales list's Export button)
 * that opens Excel / PDF choices — keeps list headers to a single line instead
 * of two separate export buttons. Closes on outside click or Escape.
 */
export function ExportMenu({ onExcel, onPdf, busy, disabled }: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <div ref={rootRef} className="relative">
      <Button
        variant="outline"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled || busy}
        onClick={() => setOpen((v) => !v)}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Download className="h-4 w-4" />
        )}
        Export
        <ChevronDown className="h-3.5 w-3.5" />
      </Button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-30 mt-1 w-44 rounded-xl border border-slate-200 bg-white py-1 text-left text-sm shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={run(onExcel)}
            className="flex w-full items-center gap-2 px-3 py-2 text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
          >
            <FileSpreadsheet className="h-4 w-4" /> Excel (CSV)
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={run(onPdf)}
            className="flex w-full items-center gap-2 px-3 py-2 text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
          >
            <FileText className="h-4 w-4" /> PDF
          </button>
        </div>
      )}
    </div>
  );
}
