import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProformaForm, toFormValues } from '@/features/proformas/ProformaForm';
import { useProformaDetail } from '@/features/proformas/api';

/**
 * Add / Edit Proforma page (EZ Health Track `proformas/add` + `proformas/edit`).
 * Like `SaleFormPage`, it renders the full-page form directly — the form owns
 * the top bar (back, title, actions), laid out like the Sales form.
 */
export function ProformaFormPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const detail = useProformaDetail(id ?? '', isEdit);

  const initialValues = useMemo(() => {
    if (!isEdit || !detail.data) return undefined;
    // Lazily import the mapper by reusing the form's own shape via a light copy.
    return toFormValues(detail.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, detail.data]);

  if (isEdit && detail.isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Back to proformas"
            title="Back to proformas"
            onClick={() => navigate('/proformas')}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1 className="text-xl font-semibold">Edit Proforma</h1>
        </div>
        <div className="flex justify-center rounded-lg border py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  return (
    <ProformaForm
      key={id ?? 'new'}
      proformaId={isEdit ? id : undefined}
      initialValues={initialValues}
      onDone={() => navigate('/proformas')}
    />
  );
}
