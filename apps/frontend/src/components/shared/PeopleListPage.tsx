import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, ArrowUpDown, Plus, Upload, X } from 'lucide-react';
import type { UseMutationResult } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { LottieLoader } from '@/components/LottieLoader';
import { InfiniteSentinel } from '@/components/shared/DataTable';
import { ExportMenu } from '@/components/shared/ExportMenu';
import { ImportDialog } from '@/components/shared/ImportDialog';
import { RowActionsMenu } from '@/components/shared/RowActionsMenu';
import {
  INFINITE_PAGE_SIZE,
  type InfiniteListParams,
  type InfiniteListResult,
} from '@/features/_shared/useInfiniteList';
import { exportReportCsv, printReport } from '@/features/reports/print-report';
import { getApiErrorMessage, requestPaged } from '@/lib/http';
import { cn } from '@/lib/utils';

/** Wait this long after the last keystroke before searching / filtering. */
const FILTER_DEBOUNCE_MS = 300;
/** Backend page-size cap — exports page through the full filtered set. */
const EXPORT_PAGE_SIZE = 100;

/** Same select styling as the Sales list toolbar ("Show N entries"). */
const selectCls =
  'flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm';

/**
 * Compact Input-style control for the column-filter row. Cells use `px-3`
 * (Sales tables use `px-4`) so the widest lists — e.g. Manufacturers' eight
 * filterable columns — still fit at 1280px without hiding the Actions column.
 */
const FILTER_CONTROL =
  'h-8 w-full min-w-[64px] rounded-md border border-input bg-background px-2 text-xs font-normal normal-case tracking-normal text-foreground shadow-xs transition-colors placeholder:text-muted-foreground hover:border-muted-foreground/40 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35';

/** One column of a People list (drives the cell, sort, filter and exports). */
export interface PeopleColumn<T> {
  key: string;
  header: string;
  /** Plain value — CSV / PDF export and the default cell. */
  value: (row: T) => string | number;
  /** Optional rich on-screen cell. */
  render?: (row: T) => ReactNode;
  /** Backend `sortBy` value; omit for a non-sortable column. */
  sortKey?: string;
  /** Backend column-filter query param; omit for no filter input. */
  filterKey?: string;
  /** `status` renders an All / Active / Inactive select in the filter row. */
  filterType?: 'text' | 'status';
  className?: string;
}

/** Optional CSV import for the list (reuses the shared ImportDialog). */
export interface PeopleImportConfig {
  /** Actions-menu label, e.g. "Add Suppliers by CSV". */
  label: string;
  endpoint: string;
  templateHeader: string;
  buildRows: (records: Record<string, string>[]) => unknown[];
}

/** An extra row action (e.g. Payments) shown in the row's Actions menu. */
export interface PeopleRowAction {
  label: string;
  onSelect: () => void;
}

/** The subset of `makeCrudHooks` the list consumes. */
interface ListHooks<T> {
  useInfiniteList: (p?: InfiniteListParams) => InfiniteListResult<T>;
  useRemove: () => UseMutationResult<unknown, unknown, string>;
}

interface Props<T extends { id: string }> {
  /** Plural title, e.g. "Suppliers". */
  title: string;
  /** Singular entity, e.g. "Supplier". */
  entity: string;
  /** Route base for Add / Edit, e.g. `/suppliers`. */
  basePath: string;
  /** API list path, e.g. `/suppliers` (used by the full-set export). */
  resource: string;
  /** Query-cache key used by `hooks` (invalidated after import). */
  queryKey: string;
  hooks: ListHooks<T>;
  columns: PeopleColumn<T>[];
  /** Fixed list params (e.g. `{ patient: 'true' }`). */
  listExtra?: Record<string, string>;
  /** Human label for the delete confirmation. */
  rowLabel: (row: T) => string;
  /** Extra per-row actions, listed in the row's Actions menu before Edit / Delete. */
  rowActions?: (row: T) => PeopleRowAction[];
  /** Override the row Edit route (defaults to `${basePath}/edit/:id`). */
  editPath?: (row: T) => string;
  importConfig?: PeopleImportConfig;
}

type SortDir = 'asc' | 'desc';

/** `value`, but only after it has stopped changing for `ms`. */
function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/**
 * People list screen (Manufacturers, Suppliers, Patients, Customers) — EZ Health
 * Track DataTables parity, laid out like the Sales list: header with Export ▾
 * (Excel / PDF), Import (CSV) and Add buttons; a toolbar with the global search
 * and "Show N entries"; the shared table styling with sortable headers and a
 * per-column filter row (all server-side) and infinite scroll; a row Actions
 * menu (extra actions, Edit, Delete with a styled confirmation); and a
 * "Showing X of Y" line. Exports page through the whole filtered set.
 */
export function PeopleListPage<T extends { id: string }>({
  title,
  entity,
  basePath,
  resource,
  queryKey,
  hooks,
  columns,
  listExtra,
  rowLabel,
  rowActions,
  editPath,
  importConfig,
}: Props<T>) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ by: string; dir: SortDir } | null>(null);
  const [toDelete, setToDelete] = useState<T | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);
  const [pageSize, setPageSize] = useState(INFINITE_PAGE_SIZE);

  const debouncedSearch = useDebounced(search.trim(), FILTER_DEBOUNCE_MS);
  const debouncedFilters = useDebounced(filters, FILTER_DEBOUNCE_MS);

  const extra = useMemo(() => {
    const out: Record<string, string> = { ...listExtra };
    for (const [k, v] of Object.entries(debouncedFilters)) {
      if (v.trim()) out[k] = v.trim();
    }
    if (sort) {
      out.sortBy = sort.by;
      out.sortDir = sort.dir;
    }
    return out;
  }, [listExtra, debouncedFilters, sort]);

  const { rows, total, isLoading, isError, hasMore, isFetchingMore, fetchMore } =
    hooks.useInfiniteList({ search: debouncedSearch, extra, limit: pageSize });
  const remove = hooks.useRemove();

  const filtered = Boolean(
    search.trim() || Object.values(filters).some((v) => v.trim()),
  );
  const clearFilters = () => {
    setSearch('');
    setFilters({});
  };
  const setFilter = (key: string, value: string) =>
    setFilters((prev) => ({ ...prev, [key]: value }));

  const toggleSort = (by: string) =>
    setSort((prev) =>
      prev?.by !== by
        ? { by, dir: 'asc' }
        : prev.dir === 'asc'
          ? { by, dir: 'desc' }
          : null,
    );

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await remove.mutateAsync(toDelete.id);
      toast.success(`${entity} deleted`);
      setToDelete(null);
    } catch (err) {
      toast.error(getApiErrorMessage(err, `Could not delete ${entity.toLowerCase()}`));
    }
  };

  /** Every row matching the current search / filters / sort (all pages). */
  const fetchAllRows = async (): Promise<T[]> => {
    const all: T[] = [];
    for (let page = 1; ; page += 1) {
      const res = await requestPaged<T>('GET', resource, {
        query: {
          page,
          limit: EXPORT_PAGE_SIZE,
          search: debouncedSearch || undefined,
          ...extra,
        },
      });
      all.push(...res.data);
      if (res.meta.page >= res.meta.totalPages || res.data.length === 0) break;
    }
    return all;
  };

  // Exports leave empty cells blank (the on-screen "—" placeholder is display-only).
  const exportColumns = columns.map((c) => ({
    key: c.key,
    header: c.header,
    value: (r: T) => {
      const v = c.value(r);
      return v === '—' ? '' : v;
    },
  }));
  const slug = title.toLowerCase().replace(/\s+/g, '-');

  const runExport = async (kind: 'excel' | 'pdf') => {
    setExporting(kind);
    try {
      const all = await fetchAllRows();
      if (all.length === 0) {
        toast.error('Nothing to export.');
        return;
      }
      if (kind === 'excel') {
        exportReportCsv(slug, exportColumns, all);
      } else if (
        !printReport({
          title,
          subtitle: `${all.length} ${all.length === 1 ? entity.toLowerCase() : title.toLowerCase()}`,
          columns: exportColumns,
          rows: all,
        })
      ) {
        toast.error('Allow pop-ups to export the PDF.');
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not export'));
    } finally {
      setExporting(null);
    }
  };

  const colCount = columns.length + 1;
  const hasFilterRow = columns.some((c) => c.filterKey);
  const plural = title.toLowerCase();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">{title}</h1>
          <p className="text-sm text-muted-foreground">
            Search, filter or sort the table, and export it to Excel or PDF.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ExportMenu
            onExcel={() => void runExport('excel')}
            onPdf={() => void runExport('pdf')}
            busy={exporting !== null}
          />
          {importConfig && (
            <Button
              variant="outline"
              title={importConfig.label}
              onClick={() => setImportOpen(true)}
            >
              <Upload className="h-4 w-4" /> Import
            </Button>
          )}
          <Button onClick={() => navigate(`${basePath}/add`)}>
            <Plus className="h-4 w-4" /> Add {entity}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder={`Search ${plural}…`}
          aria-label={`Search ${plural}`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        {filtered && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            <X className="h-4 w-4" /> Clear filters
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

      {/* Same wrapper + ui/table primitives as the shared DataTable (Sales). */}
      <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card shadow-card">
        <Table className="min-w-[880px]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {columns.map((c) => (
                <TableHead
                  key={c.key}
                  scope="col"
                  aria-sort={
                    sort && c.sortKey && sort.by === c.sortKey
                      ? sort.dir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                  className={cn('whitespace-nowrap px-3', c.className)}
                >
                  {c.sortKey ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 uppercase tracking-wide transition-colors hover:text-foreground"
                      onClick={() => toggleSort(c.sortKey!)}
                      title={`Sort by ${c.header}`}
                    >
                      {c.header}
                      <SortIcon
                        dir={sort?.by === c.sortKey ? sort.dir : undefined}
                      />
                    </button>
                  ) : (
                    c.header
                  )}
                </TableHead>
              ))}
              <TableHead
                scope="col"
                className="w-px whitespace-nowrap px-3 text-right"
              >
                Actions
              </TableHead>
            </TableRow>
            {hasFilterRow && (
              <TableRow className="hover:bg-transparent">
                {columns.map((c) => (
                  <TableHead key={c.key} className="h-auto px-3 py-2">
                    {c.filterKey &&
                      (c.filterType === 'status' ? (
                        <select
                          className={FILTER_CONTROL}
                          aria-label={`Filter by ${c.header}`}
                          value={filters[c.filterKey] ?? ''}
                          onChange={(e) => setFilter(c.filterKey!, e.target.value)}
                        >
                          <option value="">All</option>
                          <option value="active">Active</option>
                          <option value="inactive">Inactive</option>
                        </select>
                      ) : (
                        <input
                          className={FILTER_CONTROL}
                          placeholder={`[${c.header}]`}
                          aria-label={`Filter by ${c.header}`}
                          value={filters[c.filterKey] ?? ''}
                          onChange={(e) => setFilter(c.filterKey!, e.target.value)}
                        />
                      ))}
                  </TableHead>
                ))}
                <TableHead className="h-auto px-3 py-2" />
              </TableRow>
            )}
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={colCount} className="text-center">
                  <div className="py-6">
                    <LottieLoader size={64} className="py-0" />
                  </div>
                </TableCell>
              </TableRow>
            ) : isError ? (
              <TableRow>
                <TableCell
                  colSpan={colCount}
                  className="py-8 text-center text-destructive"
                >
                  Could not load {plural}. Please try again.
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={colCount}
                  className="py-8 text-center text-muted-foreground"
                >
                  {filtered
                    ? `No ${plural} match these filters.`
                    : `No ${plural} yet.`}
                </TableCell>
              </TableRow>
            ) : (
              <>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    {columns.map((c) => (
                      <TableCell key={c.key} className={cn('px-3', c.className)}>
                        {c.render ? c.render(r) : c.value(r)}
                      </TableCell>
                    ))}
                    <TableCell className="w-px whitespace-nowrap px-3 text-right">
                      <div className="flex justify-end">
                        <RowActionsMenu
                          label={`Actions for ${rowLabel(r)}`}
                          items={[
                            ...(rowActions?.(r) ?? []),
                            {
                              label: `Edit ${entity}`,
                              onSelect: () =>
                                navigate(
                                  editPath ? editPath(r) : `${basePath}/edit/${r.id}`,
                                ),
                            },
                            'divider',
                            {
                              label: `Delete ${entity}`,
                              destructive: true,
                              onSelect: () => setToDelete(r),
                            },
                          ]}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                <InfiniteSentinel
                  colSpan={colCount}
                  infinite={{ hasMore, isFetchingMore, onLoadMore: fetchMore }}
                />
              </>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap justify-end gap-6 px-1 text-sm text-muted-foreground">
        <span>
          Showing{' '}
          <strong className="tabular-nums text-foreground">{rows.length}</strong>{' '}
          of <strong className="tabular-nums text-foreground">{total}</strong>{' '}
          {total === 1 ? entity.toLowerCase() : plural}
        </span>
      </div>

      {/* ── Delete confirmation ── */}
      <Dialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && !remove.isPending && setToDelete(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">Delete {entity.toLowerCase()}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Delete {entity.toLowerCase()}{' '}
            <span className="font-semibold text-foreground">
              {toDelete ? rowLabel(toDelete) : ''}
            </span>
            ? It will be removed from this list.
          </p>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              className="rounded-md"
              onClick={() => setToDelete(null)}
              disabled={remove.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="rounded-md"
              loading={remove.isPending}
              onClick={confirmDelete}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {importConfig && (
        <ImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          title={importConfig.label}
          endpoint={importConfig.endpoint}
          invalidateKey={queryKey}
          templateHeader={importConfig.templateHeader}
          buildRows={importConfig.buildRows}
        />
      )}
    </div>
  );
}

/** Status pill — Active green, Inactive red (same look as the Proformas list). */
export function StatusPill({ active }: { active: boolean }) {
  return (
    <span
      className={cn(
        'inline-block rounded-full px-2.5 py-0.5 text-xs font-medium',
        active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700',
      )}
    >
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

function SortIcon({ dir }: { dir?: SortDir }) {
  if (dir === 'asc') return <ArrowUp className="h-3 w-3 text-foreground" />;
  if (dir === 'desc') return <ArrowDown className="h-3 w-3 text-foreground" />;
  return <ArrowUpDown className="h-3 w-3 text-muted-foreground/60" />;
}
