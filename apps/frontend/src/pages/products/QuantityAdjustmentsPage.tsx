import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Plus, FileSpreadsheet, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DataTable, type Column } from '@/components/shared/DataTable';
import { RowActionsMenu } from '@/components/shared/RowActionsMenu';
import { getApiErrorMessage } from '@/lib/http';
import { formatDate } from '@/lib/datetime';
import { exportCsv } from '@/lib/csv';
import { useBranchOptions } from '@/features/_shared/branches';
import {
  useAllAdjustments,
  useDeleteAdjustment,
  type AdjustmentRow,
} from '@/features/products/api';
import { AdjustmentFormDialog } from '@/features/products/AdjustmentFormDialog';
import { usePermissions, permKey } from '@/features/permissions/api';

/** Date-only formatter tolerant of null (falls back to createdAt upstream). */
function fmtDate(iso: string | null): string {
  return formatDate(iso);
}

/**
 * Standalone Quantity Adjustments page (EZHT `products/quantity_adjustments`):
 * the tenant-wide history of every stock adjustment, with an "Add adjustment"
 * action and per-row delete (which reverses the stock effect).
 */
export function QuantityAdjustmentsPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const limit = 50;

  const { data, isLoading, refetch } = useAllAdjustments({ page, limit, search });
  const del = useDeleteAdjustment();
  const { data: branches } = useBranchOptions();
  const { can } = usePermissions();
  const canAdjust = can(permKey('products', 'adjust_stock'));

  const rows = data?.data ?? [];
  const totalPages = data?.meta.totalPages ?? 1;

  const branchName = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of branches ?? []) map.set(b.id, b.name);
    return (id: string | null) => (id ? (map.get(id) ?? '—') : '—');
  }, [branches]);

  const exportRows = () => {
    if (rows.length === 0) {
      toast.error('Nothing to export.');
      return;
    }
    exportCsv(
      'quantity-adjustments.csv',
      rows.map((r) => ({
        date: fmtDate(r.adjustedAt ?? r.createdAt),
        product_code: r.product?.code ?? '',
        product_name: r.product?.name ?? '',
        quantity: r.quantity,
        type: r.type === 'ADDITION' ? 'Addition' : 'Subtraction',
        warehouse: branchName(r.branchId),
      })),
    );
  };

  const onDelete = async (row: AdjustmentRow) => {
    if (!confirm('Delete this adjustment and reverse its stock effect?')) return;
    try {
      await del.mutateAsync({ productId: row.productId, adjId: row.id });
      toast.success('Adjustment deleted');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete adjustment'));
    }
  };

  const columns: Column<AdjustmentRow>[] = [
    { key: 'date', header: 'Date', render: (r) => fmtDate(r.adjustedAt ?? r.createdAt) },
    { key: 'code', header: 'Product Code', render: (r) => r.product?.code ?? '—' },
    { key: 'name', header: 'Product Name', render: (r) => r.product?.name ?? '—' },
    { key: 'variant', header: 'Product Variant', render: () => '—' },
    {
      key: 'quantity',
      header: 'Quantity',
      className: 'text-right',
      render: (r) => String(Math.abs(r.quantity)),
    },
    {
      key: 'type',
      header: 'Type',
      render: (r) => (
        <span
          className={
            r.type === 'ADDITION' ? 'text-green-600' : 'text-destructive'
          }
        >
          {r.type === 'ADDITION' ? 'Addition' : 'Subtraction'}
        </span>
      ),
    },
    { key: 'warehouse', header: 'Warehouse', render: (r) => branchName(r.branchId) },
    {
      key: 'actions',
      header: 'Actions',
      className: 'text-right w-px whitespace-nowrap',
      render: (r) => (
        <div className="flex justify-end">
          <RowActionsMenu
            label={`Actions for ${r.product?.name ?? 'adjustment'}`}
            items={[
              {
                label: 'Delete',
                destructive: true,
                disabled: !canAdjust,
                title: canAdjust ? undefined : 'No stock-adjust permission',
                onSelect: () => onDelete(r),
              },
            ]}
          />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Quantity Adjustments</h1>
          <p className="text-sm text-muted-foreground">
            History of stock additions and subtractions across products.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={exportRows} title="Export to Excel">
            <FileSpreadsheet className="h-4 w-4" /> Export to Excel
          </Button>
          <Button variant="outline" onClick={() => window.print()} title="Export to PDF">
            <FileText className="h-4 w-4" /> Export to PDF
          </Button>
          <Button
            onClick={() => setAddOpen(true)}
            disabled={!canAdjust}
            title={canAdjust ? undefined : 'No stock-adjust permission'}
          >
            <Plus className="h-4 w-4" /> Add adjustment
          </Button>
        </div>
      </div>

      <Input
        placeholder="Search by product code or name…"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(1);
        }}
        className="max-w-sm"
      />

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        emptyMessage="No adjustments recorded yet."
      />

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </Button>
          <span className="text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}

      <AdjustmentFormDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onSaved={() => {
          setAddOpen(false);
          void refetch();
        }}
      />
    </div>
  );
}
