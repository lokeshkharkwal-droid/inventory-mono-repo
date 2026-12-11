import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import {
  Boxes,
  ChevronDown,
  Copy,
  Eye,
  Image as ImageIcon,
  ListOrdered,
  Pencil,
  Pill,
  Printer,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { openPrintDocument } from '@/lib/print';
import { getApiErrorMessage } from '@/lib/http';
import type { ProductListRow } from './api';

/** Approximate height of the open menu (11 items + 2 dividers), used to decide whether to flip it up. */
const MENU_HEIGHT = 420;

interface ProductActionsMenuProps {
  row: ProductListRow;
  canCreate: boolean;
  canAdjust: boolean;
  canDelete: boolean;
  duplicatePending?: boolean;
  onView: (row: ProductListRow) => void;
  onEdit: (row: ProductListRow) => void;
  onDelete: (row: ProductListRow) => void;
  onDrugs: (row: ProductListRow) => void;
  onDuplicate: (row: ProductListRow) => void;
  onViewImage: (row: ProductListRow) => void;
  onAdjust: (row: ProductListRow) => void;
  onStock: (row: ProductListRow) => void;
  onSerials: (row: ProductListRow) => void;
}

/**
 * All product row actions (Product details, Edit, the EZHT secondary actions and
 * Delete) collected in one "Actions" menu so the products table keeps
 * single-line rows. Same portal-dropdown pattern as `ProformaActionsMenu`: the menu is
 * pinned to the trigger with `position: fixed`, so the table's overflow wrapper
 * can't clip it, and it flips upwards near the bottom of the viewport.
 */
export function ProductActionsMenu({
  row,
  canCreate,
  canAdjust,
  canDelete,
  duplicatePending,
  onView,
  onEdit,
  onDelete,
  onDrugs,
  onDuplicate,
  onViewImage,
  onAdjust,
  onStock,
  onSerials,
}: ProductActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{
    top?: number;
    bottom?: number;
    right: number;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const place = () => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const right = window.innerWidth - r.right;
    const below = window.innerHeight - r.bottom;
    if (below < MENU_HEIGHT + 8 && r.top > below) {
      setPos({ bottom: window.innerHeight - r.top + 4, right });
    } else {
      setPos({ top: r.bottom + 4, right });
    }
  };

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
    const onScrollOrResize = () => place();
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open]);

  /** Close the menu, then run the item's action. */
  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  const print = async (path: string) => {
    try {
      const opened = await openPrintDocument(path);
      if (!opened) toast.error('Pop-up blocked — allow pop-ups to print.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not open the document'));
    }
  };

  return (
    <>
      <Button
        ref={triggerRef}
        variant="outline"
        size="sm"
        className="h-8 gap-1 rounded-lg border-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-50 hover:text-slate-900"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions for ${row.name}`}
        onClick={toggle}
      >
        Actions <ChevronDown className="h-3.5 w-3.5" />
      </Button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: pos.top,
              bottom: pos.bottom,
              right: pos.right,
              zIndex: 1000,
            }}
            role="menu"
            className="w-52 rounded-xl border border-slate-200 bg-white py-1 text-left text-xs shadow-lg"
          >
            <MenuItem icon={<Eye />} onClick={run(() => onView(row))}>
              Product details
            </MenuItem>
            <MenuItem icon={<Pencil />} onClick={run(() => onEdit(row))}>
              Edit
            </MenuItem>
            <Divider />
            <MenuItem icon={<Pill />} onClick={run(() => onDrugs(row))}>
              Drugs
            </MenuItem>
            <MenuItem
              icon={<Copy />}
              disabled={!canCreate || duplicatePending}
              title={canCreate ? undefined : 'No create permission'}
              onClick={run(() => onDuplicate(row))}
            >
              Duplicate product
            </MenuItem>
            <MenuItem icon={<ImageIcon />} onClick={run(() => onViewImage(row))}>
              View image
            </MenuItem>
            <MenuItem
              icon={<Printer />}
              onClick={run(() => void print(`/print/product/${row.id}/barcode`))}
            >
              Print barcode
            </MenuItem>
            <MenuItem
              icon={<Printer />}
              onClick={run(() => void print(`/print/product/${row.id}/label`))}
            >
              Print label
            </MenuItem>
            <MenuItem
              icon={<SlidersHorizontal />}
              disabled={!canAdjust}
              title={canAdjust ? undefined : 'No stock-adjust permission'}
              onClick={run(() => onAdjust(row))}
            >
              Adjust quantity
            </MenuItem>
            <MenuItem
              icon={<Boxes />}
              disabled={!canAdjust}
              title={canAdjust ? undefined : 'No stock-adjust permission'}
              onClick={run(() => onStock(row))}
            >
              Stock / rack
            </MenuItem>
            <MenuItem icon={<ListOrdered />} onClick={run(() => onSerials(row))}>
              Serials / batches
            </MenuItem>
            <Divider />
            <MenuItem
              icon={<Trash2 />}
              destructive
              disabled={!canDelete}
              title={canDelete ? undefined : 'No delete permission'}
              onClick={run(() => onDelete(row))}
            >
              Delete
            </MenuItem>
          </div>,
          document.body,
        )}
    </>
  );
}

function Divider() {
  return <div role="separator" className="my-1 border-t border-slate-100" />;
}

function MenuItem({
  children,
  icon,
  onClick,
  disabled,
  title,
  destructive,
}: {
  children: ReactNode;
  icon: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      role="menuitem"
      className={cn(
        'flex w-full items-center gap-2 px-3 py-2 text-left text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 [&_svg]:h-3.5 [&_svg]:w-3.5',
        destructive && 'text-destructive hover:bg-red-50 hover:text-destructive',
        disabled &&
          'cursor-not-allowed text-slate-300 hover:bg-transparent hover:text-slate-300',
      )}
    >
      {icon}
      {children}
    </button>
  );
}
