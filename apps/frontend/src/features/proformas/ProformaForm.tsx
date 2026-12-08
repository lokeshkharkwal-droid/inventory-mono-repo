import { useCallback, useEffect, useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { ArrowLeft, RotateCcw, Trash2 } from 'lucide-react';
import { InfiniteSelect } from '@/components/shared/InfiniteSelect';
import { NotesRichTextEditor } from '@/components/shared/NotesRichTextEditor';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/ui/field-error';
import { getApiErrorMessage } from '@/lib/http';
import { applyApiFieldErrors } from '@/lib/form-errors';
import { useTaxRates } from '@/features/_shared/options';
import { computeOrder } from '@/features/orders/totals';
import type { ProductListRow } from '@/features/products/api';
import { ProductSearchAdd } from './ProductSearchAdd';
import {
  useCreateProforma,
  useUpdateProforma,
  type ProformaDetail,
} from './api';

/** Same native-select styling as the Sales form (`OrderForm`). */
const selectCls =
  'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm aria-[invalid=true]:border-destructive';
/** Compact controls inside the order-items table (as on the Sales form). */
const inputSm = 'h-9';

interface LineRow {
  productId: string;
  productName?: string;
  productCode?: string;
  quantity: string;
  quantityMethod: string;
  unitPrice: string;
  discount: string;
  taxRateId: string;
  taxRate: string;
}
interface LabRow {
  name: string;
  price: string;
  type: string;
}

interface FormValues {
  name: string;
  customerId: string;
  reference: string;
  date: string;
  status: string;
  /** Not editable on this form; carried through from a loaded proforma (edit). */
  orderDiscount: string;
  /** Not editable on this form; carried through from a loaded proforma (edit). */
  shipping: string;
  /** Rich-text HTML from the TinyMCE editor ("More Options" → Note). */
  note: string;
  items: LineRow[];
  /** Not editable on this form; carried through from a loaded proforma (edit). */
  labTests: LabRow[];
}

const EMPTY_ROW: LineRow = {
  productId: '',
  productName: '',
  productCode: '',
  quantity: '1',
  quantityMethod: '1',
  unitPrice: '0',
  discount: '0',
  taxRateId: '',
  taxRate: '0',
};

/**
 * A date as `YYYY-MM-DD` in the user's local time zone (the date input's
 * format) — the same calendar day the proforma list shows for it.
 */
function localIsoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Today as `YYYY-MM-DD` (local). */
function today(): string {
  return localIsoDate(new Date());
}

function defaults(): FormValues {
  return {
    name: '',
    customerId: '',
    reference: '',
    date: today(),
    status: 'ACTIVE',
    orderDiscount: '0',
    shipping: '0',
    note: '',
    items: [],
    labTests: [],
  };
}

/** Map a loaded proforma (edit mode) into the form's string-based shape. */
export function toFormValues(p: ProformaDetail): FormValues {
  return {
    name: p.name ?? '',
    customerId: '',
    reference: p.reference,
    // Local calendar day (not the UTC one) so it matches the list's date.
    date: p.date ? localIsoDate(new Date(p.date)) : '',
    status: p.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    orderDiscount: String(Number(p.orderDiscount ?? 0) || 0),
    shipping: String(Number(p.shipping ?? 0) || 0),
    note: p.note ?? '',
    items: (p.items ?? []).map((it) => ({
      productId: it.productId,
      productName: it.productName,
      productCode: it.productCode ?? '',
      quantity: String(Number(it.quantity)),
      quantityMethod: String(it.quantityMethod ?? 1),
      unitPrice: String(Number(it.unitPrice)),
      discount: String(Number(it.discount ?? 0)),
      taxRateId: '',
      taxRate: String(Number(it.taxRate ?? 0)),
    })),
    labTests: Array.isArray(p.labTests)
      ? p.labTests
          .filter((l) => l?.name)
          .map((l) => ({
            name: l.name,
            price: String(Number(l.price ?? 0) || 0),
            type: l.type || 'LAB_TEST',
          }))
      : [],
  };
}

interface Props {
  /** Called after a successful save or on cancel. */
  onDone: () => void;
  /** When set, the form edits this proforma (EZHT `proformas/edit`) instead of creating. */
  proformaId?: string;
  /** Prefill values (edit mode). */
  initialValues?: FormValues;
}

/**
 * Proforma form — EZ Health Track `proformas/add` / `proformas/edit` parity, laid
 * out like the Sales form (`OrderForm`): a top bar (back, title, Cancel / Reset /
 * Submit), a bordered details section (name, date, status, customer, reference),
 * an "Order items" section whose products are added from the barcode / search
 * box (net unit price, quantity, quantity method Single/Combined, discount, tax
 * and a live per-line subtotal), then "More options" (rich-text Note) beside the
 * totals card. In edit mode (`proformaId`) it updates in place.
 */
export function ProformaForm({ onDone, proformaId, initialValues }: Props) {
  const isEdit = Boolean(proformaId);
  const create = useCreateProforma();
  const update = useUpdateProforma(proformaId ?? '');
  const mutation = isEdit ? update : create;
  const { data: taxRates } = useTaxRates();
  const [moreOptions, setMoreOptions] = useState(Boolean(initialValues?.note));
  /** Bumped by Reset to clear the product search box. */
  const [searchKey, setSearchKey] = useState(0);

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    setError,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: initialValues ?? defaults(),
    mode: 'onTouched',
  });

  // Edit mode: once tax rates load, resolve each line's `taxRateId` from its rate
  // so the tax dropdown reflects the saved tax (the subtotal already uses `taxRate`).
  const resolveTaxRateIds = useCallback(() => {
    if (!isEdit || !taxRates?.length || !initialValues) return;
    initialValues.items.forEach((it, i) => {
      const rate = Number(it.taxRate || 0);
      if (rate > 0) {
        const match = taxRates.find((t) => Number(t.rate) === rate);
        if (match) setValue(`items.${i}.taxRateId`, match.id);
      }
    });
  }, [isEdit, taxRates, initialValues, setValue]);
  useEffect(() => resolveTaxRateIds(), [resolveTaxRateIds]);

  const items = useFieldArray({ control, name: 'items' });

  // useWatch re-renders reliably on nested field-array edits (plain watch() does
  // not), so the per-line subtotals and the totals summary stay in sync.
  const live = useWatch({ control }) as Partial<FormValues>;
  const watchedItems = useMemo(() => live.items ?? [], [live.items]);

  // Order discount / tax / shipping aren't edited on this form, but a loaded
  // proforma's values are carried through so the totals preview stays honest.
  const totals = useMemo(
    () =>
      computeOrder({
        lines: watchedItems.map((l) => ({
          quantity: Number(l?.quantity || 0),
          unitPrice: Number(l?.unitPrice || 0),
          discount: l?.discount,
          taxRatePercent: Number(l?.taxRate || 0),
        })),
        orderDiscount: live.orderDiscount,
        shipping: Number(live.shipping || 0),
      }),
    [watchedItems, live.orderDiscount, live.shipping],
  );
  /** Sum of the line subtotals (tax included) — the legacy "Total". */
  const linesTotal = totals.lines.reduce((s, l) => s + l.subtotal, 0);
  /**
   * Clinical (lab / radiology / blood) lines carried through from an older
   * proforma. No longer editable here, but the server adds their prices to the
   * total, so they're shown (read-only) and counted to keep the preview honest.
   */
  const labTotal = (live.labTests ?? []).reduce(
    (s, l) => s + (Number(l?.price) || 0),
    0,
  );
  const grandTotal = totals.grandTotal + labTotal;

  /**
   * Add a product picked in the search box. Like the legacy form, a product
   * already on a "Combined" line just gets +1 quantity; otherwise (Single) it
   * gets a line of its own.
   */
  const addProduct = (p: ProductListRow) => {
    const rows = getValues('items');
    const combined = rows.findIndex(
      (r) => r.productId === p.id && r.quantityMethod === '2',
    );
    if (combined >= 0) {
      const qty = Number(rows[combined]?.quantity || 0) + 1;
      setValue(`items.${combined}.quantity`, String(qty), {
        shouldDirty: true,
      });
      return;
    }
    items.append(
      {
        ...EMPTY_ROW,
        productId: p.id,
        productName: p.name,
        productCode: p.code ?? '',
        unitPrice: String(p.price ?? 0),
      },
      { shouldFocus: false },
    );
  };

  /** Reset (legacy red button): back to a blank form, or to the loaded proforma. */
  const onReset = () => {
    reset(initialValues ?? defaults());
    resolveTaxRateIds();
    setMoreOptions(Boolean(initialValues?.note));
    setSearchKey((k) => k + 1);
  };

  const submit = handleSubmit(async (v) => {
    const productItems = v.items
      .filter((i) => i.productId)
      .map((i) => ({
        productId: i.productId,
        quantity: Number(i.quantity || 0),
        quantityMethod: Number(i.quantityMethod || 1),
        unitPrice: Number(i.unitPrice || 0),
        taxRate: Number(i.taxRate || 0),
        discount: Number(i.discount || 0),
      }));
    if (productItems.length === 0) {
      toast.error('Add at least one product line.');
      return;
    }
    const labTests = v.labTests
      .filter((l) => l.name)
      .map((l) => ({
        name: l.name,
        price: Number(l.price || 0),
        type: l.type || 'LAB_TEST',
      }));
    // Add mode: the Date box is prefilled with today; left as-is, let the server
    // stamp the current time exactly as it did when Date was left blank.
    const date =
      !isEdit && v.date === today() ? undefined : v.date || undefined;
    const payload = {
      name: v.name,
      customerId: v.customerId || undefined,
      status: v.status || undefined,
      reference: v.reference || undefined,
      date,
      orderDiscount: Number(v.orderDiscount || 0) || undefined,
      shipping: Number(v.shipping || 0) || undefined,
      note: v.note || undefined,
      items: productItems,
      labTests: labTests.length ? labTests : undefined,
    };
    try {
      if (isEdit) {
        await update.mutateAsync(payload);
        toast.success('Proforma updated');
      } else {
        await create.mutateAsync(payload);
        toast.success('Proforma created');
        reset(defaults());
      }
      onDone();
    } catch (err) {
      const mapped = applyApiFieldErrors(err, setError, {
        fields: ['name', 'customerId', 'reference', 'date'],
      });
      if (!mapped)
        toast.error(
          getApiErrorMessage(
            err,
            isEdit ? 'Could not update proforma' : 'Could not create proforma',
          ),
        );
    }
  });

  const pending = mutation.isPending;

  return (
    <form onSubmit={submit} className="space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Back to proformas"
            title="Back to proformas"
            onClick={onDone}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1 className="text-xl font-semibold">
            {isEdit ? 'Edit' : 'Add'} Proforma
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onReset}
            disabled={pending}
          >
            <RotateCcw className="h-4 w-4" /> Reset
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving…' : isEdit ? 'Update' : 'Submit'}
          </Button>
        </div>
      </div>

      {/* ── Details ── */}
      <section className="grid grid-cols-1 gap-4 rounded-lg border p-4 sm:grid-cols-2 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="name">
            Name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="name"
            placeholder="Proforma name"
            aria-invalid={errors.name ? true : undefined}
            {...register('name', { required: 'Please enter/select a value' })}
          />
          <FieldError message={errors.name?.message} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="date">Date</Label>
          <Input id="date" type="date" {...register('date')} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="status">Status</Label>
          <select id="status" className={selectCls} {...register('status')}>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="customerId">Customer</Label>
          <Controller
            control={control}
            name="customerId"
            render={({ field }) => (
              <InfiniteSelect
                id="customerId"
                value={field.value}
                onChange={field.onChange}
                queryKey={['customers']}
                path="/customers"
                getOptionValue={(c) => c.id}
                getOptionLabel={(c) => c.name}
                placeholder="Select customer…"
                clearable
              />
            )}
          />
          <FieldError message={errors.customerId?.message} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reference">Reference</Label>
          <Input
            id="reference"
            placeholder="Auto if blank"
            aria-invalid={errors.reference ? true : undefined}
            {...register('reference')}
          />
          <FieldError message={errors.reference?.message} />
        </div>
      </section>

      {/* ── Order items: product search (barcode / name / code) + table ── */}
      <section className="space-y-3 rounded-lg border p-4">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-base">
            Order items <span className="text-destructive">*</span>
          </Label>
          {items.fields.length > 0 && (
            <span className="text-sm text-muted-foreground">
              {items.fields.length}{' '}
              {items.fields.length === 1 ? 'product' : 'products'}
            </span>
          )}
        </div>
        <ProductSearchAdd key={searchKey} onAdd={addProduct} />
        {/* `relative` keeps the sr-only "Remove" header inside the scroll box. */}
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-2">Product Name (Product Code)</th>
                <th className="w-[110px] px-1 text-right">Net Unit Price</th>
                <th className="w-[80px] px-1 text-center">Quantity</th>
                <th className="w-[120px] px-1">Quantity Method</th>
                <th className="w-[90px] px-1 text-right">Discount</th>
                <th className="w-[180px] px-1">Product Tax</th>
                <th className="w-[100px] px-1 text-right">Subtotal</th>
                <th className="w-[44px]">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.fields.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="py-8 text-center text-muted-foreground"
                  >
                    No products added — search above to add products
                  </td>
                </tr>
              )}
              {items.fields.map((f, i) => {
                const row = watchedItems[i];
                const name = row?.productName ?? '';
                return (
                  <tr key={f.id} className="border-b">
                    <td className="py-2 pr-2">
                      <span className="font-medium">{name}</span>
                      {row?.productCode && (
                        <span className="text-muted-foreground">
                          {' '}
                          ({row.productCode})
                        </span>
                      )}
                    </td>
                    <td className="px-1 py-2">
                      <Input
                        type="number"
                        step="any"
                        className={`${inputSm} text-right`}
                        aria-label={`Net unit price — ${name}`}
                        {...register(`items.${i}.unitPrice`)}
                      />
                    </td>
                    <td className="px-1 py-2">
                      <Input
                        type="number"
                        step="any"
                        className={`${inputSm} text-center`}
                        aria-label={`Quantity — ${name}`}
                        {...register(`items.${i}.quantity`)}
                      />
                    </td>
                    <td className="px-1 py-2">
                      <select
                        className={`${selectCls} ${inputSm}`}
                        aria-label={`Quantity method — ${name}`}
                        {...register(`items.${i}.quantityMethod`)}
                      >
                        <option value="1">Single</option>
                        <option value="2">Combined</option>
                      </select>
                    </td>
                    <td className="px-1 py-2">
                      <Input
                        className={`${inputSm} text-right`}
                        placeholder="0 or 5%"
                        aria-label={`Discount — ${name}`}
                        {...register(`items.${i}.discount`)}
                      />
                    </td>
                    <td className="px-1 py-2">
                      <select
                        className={`${selectCls} ${inputSm}`}
                        aria-label={`Product tax — ${name}`}
                        value={row?.taxRateId ?? ''}
                        onChange={(e) => {
                          const tr = (taxRates ?? []).find(
                            (t) => t.id === e.target.value,
                          );
                          setValue(`items.${i}.taxRateId`, e.target.value);
                          setValue(
                            `items.${i}.taxRate`,
                            tr ? String(tr.rate) : '0',
                          );
                        }}
                      >
                        <option value="">No tax</option>
                        {(taxRates ?? []).map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.rate}%)
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-1 py-2 text-right tabular-nums">
                      {(totals.lines[i]?.subtotal ?? 0).toFixed(2)}
                    </td>
                    <td className="px-1 py-2 text-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${name}`}
                        title="Remove"
                        onClick={() => items.remove(i)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {items.fields.length > 0 && (
              <tfoot className="font-semibold">
                <tr>
                  <td colSpan={2} className="py-2 pr-2">
                    Total
                  </td>
                  <td className="px-1 py-2 text-center tabular-nums">
                    {Number(totals.totalItems.toFixed(2))}
                  </td>
                  <td />
                  <td className="px-1 py-2 text-right tabular-nums">
                    {totals.productDiscount.toFixed(2)}
                  </td>
                  <td className="px-1 py-2 text-right tabular-nums">
                    {totals.productTax.toFixed(2)}
                  </td>
                  <td className="px-1 py-2 text-right tabular-nums">
                    {linesTotal.toFixed(2)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      <div className="grid items-start gap-6 md:grid-cols-2">
        {/* ── More options (Note only) ── */}
        <section className="space-y-3 rounded-lg border p-4">
          <label className="flex cursor-pointer select-none items-center gap-2 text-base font-medium">
            <input
              type="checkbox"
              className="h-4 w-4 cursor-pointer accent-primary"
              checked={moreOptions}
              onChange={(e) => setMoreOptions(e.target.checked)}
            />
            More options
          </label>
          {moreOptions && (
            <div className="space-y-1.5">
              <Label>Note</Label>
              <Controller
                control={control}
                name="note"
                render={({ field }) => (
                  <NotesRichTextEditor
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Add a note…"
                    minHeight={120}
                    maxHeight={420}
                  />
                )}
              />
            </div>
          )}
        </section>

        {/* ── Totals ── */}
        <section className="space-y-1 rounded-lg border p-4 text-sm">
          <SummaryRow
            label="Items"
            value={`${items.fields.length} (${totals.totalItems.toFixed(2)})`}
          />
          <SummaryRow label="Total" value={linesTotal.toFixed(2)} />
          {labTotal > 0 && (
            <SummaryRow label="Lab tests" value={labTotal.toFixed(2)} />
          )}
          <SummaryRow
            label="Order discount"
            value={totals.orderDiscount.toFixed(2)}
          />
          <SummaryRow label="Order tax" value={totals.orderTax.toFixed(2)} />
          <SummaryRow label="Shipping" value={totals.shipping.toFixed(2)} />
          <div className="mt-2 flex items-center justify-between border-t pt-2 text-base font-semibold">
            <span>Grand total</span>
            <span className="tabular-nums">{grandTotal.toFixed(2)}</span>
          </div>
        </section>
      </div>
    </form>
  );
}

/** One label / value line of the totals card (as on the Sales form). */
function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
