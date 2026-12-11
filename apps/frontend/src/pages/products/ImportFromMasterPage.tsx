import { useState } from 'react';
import { toast } from 'sonner';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DataTable, type Column } from '@/components/shared/DataTable';
import { ExportMenu } from '@/components/shared/ExportMenu';
import { useRowSelection } from '@/components/shared/bulk-pdf';
import { getApiErrorMessage, requestPaged } from '@/lib/http';
import { exportCsv } from '@/lib/csv';
import { printReport } from '@/features/reports/print-report';
import type { ReportColumn } from '@/features/reports/types';
import {
  useInfiniteMasterProducts,
  useImportMasterProducts,
  type MasterProduct,
} from '@/features/master-products/api';
import { usePermissions, permKey } from '@/features/permissions/api';

const money = (n: number | null | undefined) =>
  n == null ? '—' : Number(n).toFixed(2);

/** Same select styling as the Sales list toolbar. */
const selectCls =
  'flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm';

/** Columns for the PDF export (mirrors the on-screen table). */
const pdfColumns: ReportColumn<MasterProduct>[] = [
  { key: 'code', header: 'Product Code', value: (r) => r.code ?? '—' },
  { key: 'name', header: 'Product Name', value: (r) => r.name },
  { key: 'category', header: 'Category', value: (r) => r.category ?? '—' },
  { key: 'subCategory', header: 'Subcategory', value: (r) => r.subCategory ?? '—' },
  { key: 'unit', header: 'Unit', value: (r) => r.unit ?? '—' },
  { key: 'cost', header: 'Unit Cost', value: (r) => money(r.cost), align: 'right' },
  { key: 'price', header: 'Unit MRP', value: (r) => money(r.price), align: 'right' },
];

/**
 * Import Products (EZHT `products/import_products`): browse the central master
 * catalogue and import products into this tenant's own catalogue — selected rows
 * ("Import Products") or everything matching the search ("Import All Products"),
 * plus Excel/PDF export. Laid out like the Sales list: one-line header, compact
 * toolbar with "Show N entries", shared DataTable selection, summary footer.
 */
export function ImportFromMasterPage() {
  const [search, setSearch] = useState('');
  const [pageSize, setPageSize] = useState(20);
  const [importingAll, setImportingAll] = useState(false);
  const [exporting, setExporting] = useState(false);
  const sel = useRowSelection();
  const { rows, total, isLoading, hasMore, isFetchingMore, fetchMore } =
    useInfiniteMasterProducts({ search, limit: pageSize });
  const importMut = useImportMasterProducts();
  const { can } = usePermissions();
  const canImport = can(permKey('products', 'create'));
  const selectedCount = sel.selectedIds.size;

  /** Every importable master matching the current search (pages of 100). */
  const fetchAllMasters = async (): Promise<MasterProduct[]> => {
    const all: MasterProduct[] = [];
    const limit = 100;
    for (let page = 1; ; page++) {
      const { data, meta } = await requestPaged<MasterProduct>(
        'GET',
        '/master-products',
        { query: { page, limit, search: search.trim() || undefined } },
      );
      all.push(...data);
      const totalPages = meta.totalPages ?? 1;
      if (page >= totalPages || data.length === 0) break;
    }
    return all;
  };

  const runImport = async (ids: string[]) => {
    if (ids.length === 0) {
      toast.error('Select at least one product to import.');
      return;
    }
    try {
      const res = await importMut.mutateAsync(ids);
      toast.success(
        `Imported ${res.imported} of ${res.total} (${res.skipped} skipped — already imported or unavailable).`,
      );
      sel.clear();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not import products'));
    }
  };

  /** Import ALL importable masters matching the search. */
  const importAll = async () => {
    setImportingAll(true);
    try {
      const all = await fetchAllMasters();
      await runImport(all.map((m) => m.id));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not import products'));
    } finally {
      setImportingAll(false);
    }
  };

  const runExport = async (kind: 'excel' | 'pdf') => {
    setExporting(true);
    try {
      const all = await fetchAllMasters();
      if (all.length === 0) {
        toast.error('Nothing to export.');
        return;
      }
      if (kind === 'excel') {
        exportCsv(
          'importable-products.csv',
          all.map((r) => ({
            code: r.code ?? '',
            name: r.name,
            category: r.category ?? '',
            subcategory: r.subCategory ?? '',
            unit: r.unit ?? '',
            unit_cost: r.cost,
            unit_mrp: r.price,
          })),
        );
      } else if (
        !printReport({
          title: 'Importable Products',
          subtitle: `${all.length} ${all.length === 1 ? 'product' : 'products'}`,
          columns: pdfColumns,
          rows: all,
        })
      ) {
        toast.error('Allow pop-ups to export the PDF.');
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not export'));
    } finally {
      setExporting(false);
    }
  };

  const busy = importMut.isPending || importingAll;

  const columns: Column<MasterProduct>[] = [
    { key: 'code', header: 'Product Code', render: (r) => r.code ?? '—' },
    { key: 'name', header: 'Product Name' },
    { key: 'category', header: 'Category', render: (r) => r.category ?? '—' },
    {
      key: 'subCategory',
      header: 'Subcategory',
      render: (r) => r.subCategory ?? '—',
    },
    { key: 'unit', header: 'Unit', render: (r) => r.unit ?? '—' },
    {
      key: 'cost',
      header: 'Unit Cost',
      className: 'text-right',
      render: (r) => money(r.cost),
    },
    {
      key: 'price',
      header: 'Unit MRP',
      className: 'text-right',
      render: (r) => money(r.price),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Import Products</h1>
          <p className="text-sm text-muted-foreground">
            Bring products from the master catalogue into your inventory.
          </p>
        </div>
        <div className="flex gap-2">
          <ExportMenu
            onExcel={() => void runExport('excel')}
            onPdf={() => void runExport('pdf')}
            busy={exporting}
          />
          <Button
            variant="outline"
            onClick={importAll}
            disabled={!canImport || busy}
            title={canImport ? undefined : 'No create permission'}
          >
            <Download className="h-4 w-4" />
            {importingAll ? 'Importing…' : 'Import All Products'}
          </Button>
          <Button
            onClick={() => runImport([...sel.selectedIds])}
            disabled={!canImport || selectedCount === 0 || busy}
            title={canImport ? undefined : 'No create permission'}
          >
            <Download className="h-4 w-4" />
            {importMut.isPending && !importingAll
              ? 'Importing…'
              : `Import Products${selectedCount ? ` (${selectedCount})` : ''}`}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder="Search by name, code or category…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        {selectedCount > 0 && (
          <>
            <span className="text-sm text-muted-foreground">
              {selectedCount} selected
            </span>
            <Button variant="ghost" size="sm" onClick={sel.clear}>
              Clear
            </Button>
          </>
        )}
        <div className="ml-auto flex items-center gap-1 text-sm text-muted-foreground">
          <span>Show</span>
          <select
            className={selectCls}
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            aria-label="Rows per batch"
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
        emptyMessage="No master products available to import."
        selection={sel.selection}
        infinite={{ hasMore, isFetchingMore, onLoadMore: fetchMore }}
      />

      <div className="flex justify-end gap-6 px-1 text-sm text-muted-foreground">
        <span>
          Loaded:{' '}
          <strong className="tabular-nums text-foreground">{rows.length}</strong>{' '}
          of{' '}
          <strong className="tabular-nums text-foreground">{total}</strong>
        </span>
        <span>
          Selected:{' '}
          <strong className="tabular-nums text-foreground">
            {selectedCount}
          </strong>
        </span>
      </div>
    </div>
  );
}
