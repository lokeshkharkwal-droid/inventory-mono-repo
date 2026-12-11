import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmailDocumentDialog } from '@/components/shared/EmailDocumentButton';
import { cn } from '@/lib/utils';
import { openPrintDocument } from '@/lib/print';
import { getApiErrorMessage } from '@/lib/http';
import { useInvalidateProformas, type ProformaListRow } from './api';
import { LabTestMappingModal } from './LabTestMappingModal';
import { BranchMappingModal } from './BranchMappingModal';
import { ProformaDetailModal } from './ProformaDetailModal';

type ActiveModal = 'details' | 'labTest' | 'branch' | 'email' | null;

/** Approximate height of the open menu (10 items + 2 dividers), used to decide whether to flip it up. */
const MENU_HEIGHT = 340;

/**
 * The proforma row "Actions" menu — EZ Health Track parity (controller
 * `Proformas::getProformas`). Items + order match the legacy dropdown exactly:
 * Proforma Details, Lab Test, Radiology, Blood Donation Type, Blood Request Type,
 * Branch, Edit Proforma. Working actions open their modal / page; Radiology /
 * Blood Donation Type / Blood Request Type are shown but DISABLED (their
 * kalnostics features don't exist yet) — greyed, never hidden or half-built.
 * Like the Sales menu, the row's Print / Email / Delete actions are folded in
 * below dividers, so the row shows only this one "Actions" button. Delete hands
 * off to the page (`onDelete`), which owns the confirmation dialog.
 *
 * The menu renders through a portal pinned to the trigger, so it floats above the
 * table instead of being clipped by the list's `overflow-hidden` wrapper.
 */
export function ProformaActionsMenu({
  proforma,
  onDelete,
}: {
  proforma: ProformaListRow;
  /** Ask the page to confirm + delete this proforma (item hidden when omitted). */
  onDelete?: () => void;
}) {
  const navigate = useNavigate();
  const refreshProformas = useInvalidateProformas();
  const [open, setOpen] = useState(false);
  const [modal, setModal] = useState<ActiveModal>(null);
  /** Set while a modal is open if it changed data (a mapping added / removed). */
  const changedRef = useRef(false);
  const [pos, setPos] = useState<{
    top?: number;
    bottom?: number;
    right: number;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const title = proforma.name || proforma.reference;

  const place = () => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const right = window.innerWidth - r.right;
    const below = window.innerHeight - r.bottom;
    // Open upwards when the menu wouldn't fit below the trigger (and fits better above).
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

  const openModal = (m: Exclude<ActiveModal, null>) => {
    changedRef.current = false;
    setModal(m);
    setOpen(false);
  };

  /**
   * Close the active modal. If an action inside it changed data (a lab test or
   * branch mapping added / removed), refresh the proformas list so the row's
   * Branch Relations / totals reflect it without a manual reload.
   */
  const closeModal = () => {
    setModal(null);
    if (changedRef.current) {
      changedRef.current = false;
      refreshProformas();
    }
  };

  const markChanged = () => {
    changedRef.current = true;
  };

  const print = async () => {
    setOpen(false);
    try {
      const opened = await openPrintDocument(`/print/proforma/${proforma.id}`);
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
        className="h-8 gap-1"
        aria-haspopup="menu"
        aria-expanded={open}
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
            className="w-56 rounded-md border border-border bg-background py-1 text-left text-sm shadow-lg"
          >
            <MenuItem onClick={() => openModal('details')}>
              Proforma Details
            </MenuItem>
            <MenuItem onClick={() => openModal('labTest')}>Lab Test</MenuItem>
            <MenuItem disabled title="Radiology is not available yet">
              Radiology
            </MenuItem>
            <MenuItem disabled title="Blood Donation Type is not available yet">
              Blood Donation Type
            </MenuItem>
            <MenuItem disabled title="Blood Request Type is not available yet">
              Blood Request Type
            </MenuItem>
            <MenuItem onClick={() => openModal('branch')}>Branch</MenuItem>
            <MenuItem
              onClick={() => {
                setOpen(false);
                navigate(`/proformas/${proforma.id}/edit`);
              }}
            >
              Edit Proforma
            </MenuItem>
            <Divider />
            <MenuItem onClick={() => void print()}>Print Proforma</MenuItem>
            <MenuItem onClick={() => openModal('email')}>Email Proforma</MenuItem>
            {onDelete && (
              <>
                <Divider />
                <MenuItem
                  destructive
                  onClick={() => {
                    setOpen(false);
                    onDelete();
                  }}
                >
                  Delete Proforma
                </MenuItem>
              </>
            )}
          </div>,
          document.body,
        )}

      <LabTestMappingModal
        proformaId={proforma.id}
        proformaName={title}
        open={modal === 'labTest'}
        onOpenChange={(o) => !o && closeModal()}
        onChanged={markChanged}
      />
      <BranchMappingModal
        proformaId={proforma.id}
        proformaName={title}
        open={modal === 'branch'}
        onOpenChange={(o) => !o && closeModal()}
        onChanged={markChanged}
      />
      <ProformaDetailModal
        proformaId={proforma.id}
        proformaName={title}
        open={modal === 'details'}
        onOpenChange={(o) => !o && closeModal()}
      />
      <EmailDocumentDialog
        type="proforma"
        id={proforma.id}
        open={modal === 'email'}
        onOpenChange={(o) => !o && closeModal()}
      />
    </>
  );
}

function Divider() {
  return <div role="separator" className="my-1 border-t border-border" />;
}

function MenuItem({
  children,
  onClick,
  disabled,
  destructive,
  title,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  destructive?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      role="menuitem"
      className={cn(
        'block w-full px-3 py-1.5 text-left hover:bg-accent',
        destructive && 'text-destructive',
        disabled &&
          'cursor-not-allowed text-muted-foreground/50 hover:bg-transparent',
      )}
    >
      {children}
    </button>
  );
}
