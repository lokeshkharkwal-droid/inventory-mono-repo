import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DataTable, type Column } from '@/components/shared/DataTable';
import { getApiErrorMessage } from '@/lib/http';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/datetime';
import {
  useInfiniteProformas,
  useDeleteProforma,
  type ProformaListRow,
} from '@/features/proformas/api';
import { ProformaActionsMenu } from '@/features/proformas/ProformaActionsMenu';
import { ProformaDetailModal } from '@/features/proformas/ProformaDetailModal';

/** Wait this long after the last keystroke before searching / filtering. */
const FILTER_DEBOUNCE_MS = 300;

/** Same select styling as the Sales list toolbar. */
const selectCls =
  'flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm';

/** `value`, but only after it has stopped changing for `ms`. */
function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/** The [start, end) ISO instants of a local calendar day (`YYYY-MM-DD`). */
function localDayBounds(day: string): { dateFrom: string; dateTo: string } {
  const [y, m, d] = day.split('-').map(Number);
  const start = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { dateFrom: start.toISOString(), dateTo: end.toISOString() };
}

/**
 * Proformas list — EZ Health Track `proformas` (List Proforma) parity, laid out
 * like the Sales list: header + primary action, a toolbar with search (name /
 * reference) plus Status, Date and Name filters (all server-side) and "Show N
 * entries", the shared DataTable (Date, Name, Reference, Branch Relations,
 * Status, Grand Total, Actions) and a totals line. Clicking a row opens the
 * proforma's details; every row action lives in the Actions menu.
 */
export function ProformasPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [nameFilter, setNameFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [pageSize, setPageSize] = useState(20);
  const [toDelete, setToDelete] = useState<ProformaListRow | null>(null);
  /** The proforma whose details modal is open (row click). */
  const [viewing, setViewing] = useState<ProformaListRow | null>(null);

  const debouncedSearch = useDebounced(search, FILTER_DEBOUNCE_MS);
  const debouncedName = useDebounced(nameFilter.trim(), FILTER_DEBOUNCE_MS);
  const extra = useMemo(
    () => ({
      name: debouncedName || undefined,
      status: statusFilter || undefined,
      ...(dateFilter ? localDayBounds(dateFilter) : {}),
    }),
    [debouncedName, statusFilter, dateFilter],
  );

  const { rows, total, isLoading, hasMore, isFetchingMore, fetchMore } =
    useInfiniteProformas({ search: debouncedSearch, extra, limit: pageSize });
  const del = useDeleteProforma();

  const loadedGrandTotal = useMemo(
    () => rows.reduce((s, r) => s + (Number(r.grandTotal) || 0), 0),
    [rows],
  );

  const filtered = Boolean(
    search.trim() || nameFilter.trim() || dateFilter || statusFilter,
  );
  const clearFilters = () => {
    setSearch('');
    setNameFilter('');
    setDateFilter('');
    setStatusFilter('');
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await del.mutateAsync(toDelete.id);
      toast.success('Proforma deleted');
      setToDelete(null);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete proforma'));
    }
  };

  const columns: Column<ProformaListRow>[] = [
    {
      key: 'date',
      header: 'Date',
      className: 'whitespace-nowrap',
      render: (r) => formatDate(r.date),
    },
    { key: 'name', header: 'Name', render: (r) => r.name || '—' },
    { key: 'reference', header: 'Reference', className: 'whitespace-nowrap' },
    {
      key: 'branches',
      header: 'Branch Relations',
      render: (r) => <BranchChips row={r} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusPill status={r.status} />,
    },
    {
      key: 'grandTotal',
      header: 'Grand Total',
      className: 'tabular-nums',
      render: (r) => Number(r.grandTotal).toFixed(2),
    },
    {
      key: 'actions',
      header: 'Actions',
      className: 'text-right w-px whitespace-nowrap',
      render: (r) => (
        <div className="flex justify-end">
          <ProformaActionsMenu proforma={r} onDelete={() => setToDelete(r)} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Proformas</h1>
          <p className="text-sm text-muted-foreground">
            Proforma invoices for customers, with their branch relations.
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => navigate('/proformas/add')}>
            <Plus className="h-4 w-4" /> Add Proforma
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder="Search by name or reference…"
          aria-label="Search proformas by name or reference"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        <select
          className={selectCls}
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
        <Input
          type="date"
          aria-label="Filter by date"
          title="Date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="w-auto"
        />
        <Input
          placeholder="Name"
          aria-label="Filter by name"
          value={nameFilter}
          onChange={(e) => setNameFilter(e.target.value)}
          className="w-40"
        />
        {filtered && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            <X className="h-4 w-4" /> Clear
          </Button>
        )}
        <div className="ml-auto flex items-center gap-1 text-sm text-muted-foreground">
          <span>Show</span>
          <select
            className={selectCls}
            aria-label="Rows per batch"
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
          >
            {[10, 20, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <span>entries</span>
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        emptyMessage={
          filtered ? 'No proformas match these filters.' : 'No proformas yet.'
        }
        infinite={{ hasMore, isFetchingMore, onLoadMore: fetchMore }}
        onRowClick={setViewing}
        rowLabel={(r) => `View details of proforma ${r.name || r.reference}`}
      />

      <div className="flex flex-wrap justify-end gap-6 px-1 text-sm text-muted-foreground">
        <span>
          Showing{' '}
          <strong className="tabular-nums text-foreground">{rows.length}</strong>{' '}
          of <strong className="tabular-nums text-foreground">{total}</strong>{' '}
          {total === 1 ? 'proforma' : 'proformas'}
        </span>
        <span>
          Grand total (loaded):{' '}
          <strong className="tabular-nums text-foreground">
            {loadedGrandTotal.toFixed(2)}
          </strong>
        </span>
      </div>

      {/* ── Proforma details (row click) ── */}
      <ProformaDetailModal
        proformaId={viewing?.id ?? ''}
        proformaName={viewing?.name || viewing?.reference || ''}
        open={viewing !== null}
        onOpenChange={(o) => !o && setViewing(null)}
      />

      {/* ── Delete confirmation ── */}
      <Dialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && !del.isPending && setToDelete(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">Delete proforma</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-600">
            Delete proforma{' '}
            <span className="font-semibold text-slate-800">
              {toDelete?.name || toDelete?.reference}
            </span>
            {toDelete?.name ? ` (${toDelete.reference})` : ''}? It will be
            removed from this list.
          </p>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              className="rounded-md"
              onClick={() => setToDelete(null)}
              disabled={del.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="rounded-md"
              loading={del.isPending}
              onClick={confirmDelete}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * "Branch Relations" chips. Prefer the richer `relations` payload (stable ids)
 * and fall back to `branchNames`, so the column still renders — and reflects a
 * just-assigned branch on refetch — even when the list sends only the names.
 */
function BranchChips({ row }: { row: ProformaListRow }) {
  const relationChips = (row.relations ?? [])
    .filter((b): b is { id: string; label: string } => Boolean(b.label))
    .map((b) => ({ key: b.id, label: b.label }));
  const branches = relationChips.length
    ? relationChips
    : (row.branchNames ?? []).map((label, i) => ({ key: `bn-${i}`, label }));
  if (!branches.length) return <>—</>;
  return (
    <div className="flex max-w-[260px] flex-wrap gap-1">
      {branches.map((b) => (
        <span
          key={b.key}
          className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground"
        >
          {b.label}
        </span>
      ))}
    </div>
  );
}

/** Status pill — Active green, Inactive red, legacy states amber. */
function StatusPill({ status }: { status: string }) {
  const s = status?.toUpperCase();
  const tone =
    s === 'ACTIVE'
      ? 'bg-green-100 text-green-700'
      : s === 'INACTIVE'
        ? 'bg-red-100 text-red-700'
        : 'bg-yellow-100 text-yellow-700';
  const label = s ? s.charAt(0) + s.slice(1).toLowerCase() : '—';
  return (
    <span
      className={cn(
        'inline-block rounded-full px-2.5 py-0.5 text-xs font-medium',
        tone,
      )}
    >
      {label}
    </span>
  );
}
