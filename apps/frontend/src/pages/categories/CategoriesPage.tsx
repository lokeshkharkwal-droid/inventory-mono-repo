import { useState } from 'react';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DataTable, type Column } from '@/components/shared/DataTable';
import { RowActionsMenu } from '@/components/shared/RowActionsMenu';
import { getApiErrorMessage } from '@/lib/http';
import {
  useInfiniteCategories,
  useDeleteCategory,
} from '@/features/categories/api';
import { CategoryFormDialog } from '@/features/categories/CategoryFormDialog';
import type { Category } from '@/features/categories/types';

/** Inventory categories list (Phase-0 vertical slice: full CRUD). */
export function CategoriesPage() {
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);

  const { rows, isLoading, hasMore, isFetchingMore, fetchMore } =
    useInfiniteCategories({ search });
  const del = useDeleteCategory();

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };
  const openEdit = (category: Category) => {
    setEditing(category);
    setDialogOpen(true);
  };

  const onDelete = async (category: Category) => {
    if (!confirm(`Delete category "${category.name}"?`)) return;
    try {
      await del.mutateAsync(category.id);
      toast.success('Category deleted');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete category'));
    }
  };

  const columns: Column<Category>[] = [
    { key: 'name', header: 'Name' },
    { key: 'code', header: 'Code', render: (r) => r.code ?? '—' },
    { key: 'sortOrder', header: 'Order' },
    {
      key: 'isActive',
      header: 'Status',
      render: (r) => (r.isActive ? 'Active' : 'Inactive'),
    },
    {
      key: 'actions',
      header: 'Actions',
      className: 'text-right w-px whitespace-nowrap',
      render: (r) => (
        <div className="flex justify-end">
          <RowActionsMenu
            label={`Actions for ${r.name}`}
            items={[
              { label: 'Edit', onSelect: () => openEdit(r) },
              'divider',
              { label: 'Delete', destructive: true, onSelect: () => onDelete(r) },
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
          <h1 className="text-xl font-semibold">Categories</h1>
          <p className="text-sm text-muted-foreground">
            Product category master data.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" /> New category
        </Button>
      </div>

      <Input
        placeholder="Search by name or code…"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
        }}
        className="max-w-sm"
      />

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        emptyMessage="No categories yet. Create your first one."
        infinite={{ hasMore, isFetchingMore, onLoadMore: fetchMore }}
      />

      <CategoryFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        category={editing}
      />
    </div>
  );
}
