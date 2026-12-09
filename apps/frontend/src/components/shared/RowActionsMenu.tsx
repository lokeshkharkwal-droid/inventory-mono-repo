import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** One entry of a {@link RowActionsMenu}. */
export interface RowAction {
  label: string;
  onSelect: () => void;
  /** Red item (e.g. Delete). */
  destructive?: boolean;
  disabled?: boolean;
  title?: string;
}

/** Menu entries: actions, plus `'divider'` separators between groups. */
export type RowActionsMenuItem = RowAction | 'divider';

/** Approximate height of one item / divider, used to decide whether to flip the menu up. */
const ITEM_HEIGHT = 32;
const DIVIDER_HEIGHT = 9;

/**
 * Generic table-row "Actions ▾" dropdown in the Sales list style (same trigger,
 * menu and item styling as `SalesActionsMenu`). The menu renders through a
 * portal pinned to the trigger with `position: fixed`, so a table's overflow
 * wrapper can't clip it; it flips upwards near the bottom of the viewport and
 * closes on an outside click.
 */
export function RowActionsMenu({
  label,
  items,
}: {
  /** Accessible name of the trigger, e.g. "Actions for Acme Ltd". */
  label: string;
  items: RowActionsMenuItem[];
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{
    top?: number;
    bottom?: number;
    right: number;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const menuHeight = items.reduce(
    (h, it) => h + (it === 'divider' ? DIVIDER_HEIGHT : ITEM_HEIGHT),
    8,
  );

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const right = window.innerWidth - r.right;
    const below = window.innerHeight - r.bottom;
    if (below < menuHeight + 8 && r.top > below) {
      setPos({ bottom: window.innerHeight - r.top + 4, right });
    } else {
      setPos({ top: r.bottom + 4, right });
    }
  }, [menuHeight]);

  const toggle = () => {
    if (!open) place();
    setOpen((v) => !v);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !triggerRef.current?.contains(t)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onScrollOrResize = () => place();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open, place]);

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        size="sm"
        className="h-8 gap-1"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={toggle}
      >
        Actions <ChevronDown className="h-3.5 w-3.5" />
      </Button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: 'fixed',
              top: pos.top,
              bottom: pos.bottom,
              right: pos.right,
              zIndex: 1000,
            }}
            className="w-56 rounded-md border border-border bg-background py-1 text-left text-sm shadow-lg"
          >
            {items.map((it, i) =>
              it === 'divider' ? (
                <div
                  key={`divider-${i}`}
                  role="separator"
                  className="my-1 border-t border-border"
                />
              ) : (
                <button
                  key={it.label}
                  type="button"
                  role="menuitem"
                  disabled={it.disabled}
                  title={it.title}
                  onClick={() => {
                    setOpen(false);
                    it.onSelect();
                  }}
                  className={cn(
                    'block w-full px-3 py-1.5 text-left hover:bg-accent',
                    it.destructive && 'text-destructive',
                    it.disabled &&
                      'cursor-not-allowed text-muted-foreground/50 hover:bg-transparent',
                  )}
                >
                  {it.label}
                </button>
              ),
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
