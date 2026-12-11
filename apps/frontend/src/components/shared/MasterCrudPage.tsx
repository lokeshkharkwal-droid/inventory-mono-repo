import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Plus, Upload, Download } from 'lucide-react';
import type { UseMutationResult } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DataTable, type Column } from '@/components/shared/DataTable';
import {
  CrudFormDialog,
  type FieldConfig,
} from '@/components/shared/CrudFormDialog';
import { ImportDialog } from '@/components/shared/ImportDialog';
import {
  RowActionsMenu,
  type RowAction,
} from '@/components/shared/RowActionsMenu';
import { getApiErrorMessage } from '@/lib/http';
import { exportCsv } from '@/lib/csv';
import type {
  InfiniteListParams,
  InfiniteListResult,
} from '@/features/_shared/useInfiniteList';

/** Optional CSV import config for a master-data page. */
export interface ImportConfig {
  endpoint: string;
  invalidateKey: string;
  templateHeader: string;
  buildRows: (records: Record<string, string>[]) => unknown[];
}

type FormValues = Record<string, string | boolean>;

interface Row {
  id: string;
}

/** The subset of makeCrudHooks this page consumes. */
export interface CrudHooks<T extends Row> {
  useInfiniteList: (p?: InfiniteListParams) => InfiniteListResult<T>;
  useCreate: () => UseMutationResult<unknown, unknown, Record<string, unknown>>;
  useUpdate: () => UseMutationResult<
    unknown,
    unknown,
    { id: string; input: Record<string, unknown> }
  >;
  useRemove: () => UseMutationResult<unknown, unknown, string>;
}

interface Props<T extends Row> {
  title: string;
  subtitle?: string;
  newLabel: string;
  hooks: CrudHooks<T>;
  /** Table columns (an edit/delete action column is appended automatically). */
  columns: Column<T>[];
  /** Form fields for create/edit. */
  fields: FieldConfig[];
  /** Blank form values for "create". */
  emptyValues: FormValues;
  /** Map a row to form values for "edit". */
  toFormValues: (row: T) => FormValues;
  /** Human label for the delete-confirm prompt. */
  rowLabel: (row: T) => string;
  /** Extra list query params (e.g. a parent filter). */
  listExtra?: Record<string, string | number | boolean | undefined>;
  /** Extra per-row actions, listed in the row's Actions menu before Edit / Delete. */
  rowActions?: (row: T) => RowAction[];
  /** Enable the CSV import button/dialog. */
  importConfig?: ImportConfig;
  /** Columns to export to CSV (defaults to the display columns' keys). */
  exportColumns?: { key: string; header: string }[];
  /**
   * When set (e.g. `/suppliers`), the New button and row Edit action navigate to
   * the separate `${formBasePath}/add` and `${formBasePath}/edit/:id` pages
   * instead of opening the inline dialog (EZ Health Track parity). Omit to keep
   * the modal form (the default for simple settings masters).
   */
  formBasePath?: string;
}

/**
 * Generic master-data CRUD screen: search + infinite-scroll table + field-driven
 * create/edit dialog + delete. Each master-data page is a thin config wrapper.
 */
export function MasterCrudPage<T extends Row>({
  title,
  subtitle,
  newLabel,
  hooks,
  columns,
  fields,
  emptyValues,
  toFormValues,
  rowLabel,
  listExtra,
  rowActions,
  importConfig,
  exportColumns,
  formBasePath,
}: Props<T>) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<T | null>(null);

  const { rows, isLoading, hasMore, isFetchingMore, fetchMore } =
    hooks.useInfiniteList({ search, extra: listExtra });
  const create = hooks.useCreate();
  const update = hooks.useUpdate();
  const remove = hooks.useRemove();

  const initialValues = useMemo(
    () => (editing ? toFormValues(editing) : emptyValues),
    [editing, toFormValues, emptyValues],
  );

  const openCreate = () => {
    if (formBasePath) {
      navigate(`${formBasePath}/add`);
      return;
    }
    setEditing(null);
    setDialogOpen(true);
  };
  const openEdit = (row: T) => {
    if (formBasePath) {
      navigate(`${formBasePath}/edit/${row.id}`);
      return;
    }
    setEditing(row);
    setDialogOpen(true);
  };

  // Errors propagate to CrudForm, which maps them onto the relevant field (or
  // falls back to a toast); success closes the dialog.
  const onSubmit = async (values: Record<string, unknown>) => {
    if (editing) {
      await update.mutateAsync({ id: editing.id, input: values });
      toast.success(`${title} updated`);
    } else {
      await create.mutateAsync(values);
      toast.success(`${title} created`);
    }
    setDialogOpen(false);
  };

  const onDelete = async (row: T) => {
    if (!confirm(`Delete "${rowLabel(row)}"?`)) return;
    try {
      await remove.mutateAsync(row.id);
      toast.success(`${title} deleted`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete'));
    }
  };

  const onExport = () => {
    const current = rows;
    if (current.length === 0) {
      toast.error('Nothing to export.');
      return;
    }
    const cols =
      exportColumns ?? columns.map((c) => ({ key: c.key, header: c.header }));
    exportCsv(
      `${title.toLowerCase().replace(/\s+/g, '-')}.csv`,
      current as unknown as Record<string, unknown>[],
      cols as { key: string; header: string }[],
    );
  };

  const allColumns: Column<T>[] = [
    ...columns,
    {
      key: 'actions',
      header: 'Actions',
      className: 'text-right w-px whitespace-nowrap',
      render: (r) => (
        <div className="flex justify-end">
          <RowActionsMenu
            label={`Actions for ${rowLabel(r)}`}
            items={[
              ...(rowActions?.(r) ?? []),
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
          <h1 className="text-xl font-semibold">{title}</h1>
          {subtitle && (
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onExport}>
            <Download className="h-4 w-4" /> Export
          </Button>
          {importConfig && (
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" /> Import
            </Button>
          )}
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> {newLabel}
          </Button>
        </div>
      </div>

      <Input
        placeholder="Search…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-sm"
      />

      <DataTable
        columns={allColumns}
        rows={rows}
        rowKey={(r) => r.id}
        isLoading={isLoading}
        infinite={{ hasMore, isFetchingMore, onLoadMore: fetchMore }}
      />

      {!formBasePath && (
        <CrudFormDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          title={editing ? `Edit ${title}` : newLabel}
          fields={fields}
          initialValues={initialValues}
          submitting={create.isPending || update.isPending}
          onSubmit={onSubmit}
        />
      )}

      {importConfig && (
        <ImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          title={`Import ${title}`}
          endpoint={importConfig.endpoint}
          invalidateKey={importConfig.invalidateKey}
          templateHeader={importConfig.templateHeader}
          buildRows={importConfig.buildRows}
        />
      )}
    </div>
  );
}
