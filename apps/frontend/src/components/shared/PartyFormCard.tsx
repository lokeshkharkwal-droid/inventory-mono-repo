import type { FormEventHandler, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/ui/field-error';
import { cn } from '@/lib/utils';

/*
 * The People (party) forms use the shared `Input` / `Select` / `InfiniteSelect`
 * primitives with their default styling, exactly like the Sales form. These are
 * the few extras those primitives don't cover.
 */
/** Red border for a control in error (`Select` has no `aria-invalid` style). */
export const FORM_FIELD_ERROR =
  'border-destructive hover:border-destructive focus-visible:border-destructive focus-visible:ring-destructive/30';
/** Red border for an `InfiniteSelect` trigger in error. */
export const FORM_PICKER_ERROR = '[&>button]:border-destructive';
/** A multi-line field styled like the shared `Input`. */
export const FORM_TEXTAREA =
  'flex min-h-[96px] w-full rounded-lg border border-input bg-background px-3.5 py-2 text-sm shadow-xs transition-colors duration-150 placeholder:text-muted-foreground hover:border-muted-foreground/40 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35';

/** The EZ Health Track form hint shown on every Add / Edit party form. */
const REQUIRED_HINT =
  'Please fill in the information below. The field labels marked with * are required input fields.';

/** A label + control + inline error, laid out like the Sales form fields. */
export function PartyField({
  label,
  htmlFor,
  required,
  error,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  /** Inline validation message. */
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('min-w-0 space-y-1.5', className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {required && <span className="ml-0.5 text-destructive">*</span>}
      </Label>
      {children}
      <FieldError message={error} />
    </div>
  );
}

interface CardProps {
  /** Entity name, e.g. "Supplier" — drives the title and messages. */
  entity: string;
  editing: boolean;
  /** List route to return to (back / Cancel / not-found button). */
  backTo: string;
  /** Edit record is loading. */
  loading?: boolean;
  /** Edit record does not exist (bad id / deleted). */
  notFound?: boolean;
  saving?: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  /** Submit label on create (defaults to `Add <entity>`). */
  submitLabel?: string;
  children: ReactNode;
}

/**
 * Page layout for the People Add / Edit forms (Manufacturer, Supplier, Patient,
 * Customer), matching the Sales form: a top bar (back, title + the legacy
 * "required fields" hint, Cancel / Submit) above a bordered section holding the
 * form body. Also renders the edit-mode loading and not-found states.
 */
export function PartyFormCard({
  entity,
  editing,
  backTo,
  loading,
  notFound,
  saving,
  onSubmit,
  submitLabel,
  children,
}: CardProps) {
  const navigate = useNavigate();
  const title = `${editing ? 'Edit' : 'Add'} ${entity}`;

  const heading = (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="shrink-0"
        aria-label="Back to list"
        title="Back to list"
        onClick={() => navigate(backTo)}
      >
        <ArrowLeft className="h-4 w-4" />
      </Button>
      <div className="min-w-0">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{REQUIRED_HINT}</p>
      </div>
    </div>
  );

  if (loading || notFound) {
    return (
      <div className="space-y-6">
        {heading}
        <section className="rounded-lg border p-4">
          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <SearchX
                className="h-8 w-8 text-muted-foreground/50"
                aria-hidden="true"
              />
              <p className="text-sm text-muted-foreground">
                This {entity.toLowerCase()} could not be found. It may have been
                deleted.
              </p>
              <Button variant="outline" onClick={() => navigate(backTo)}>
                <ArrowLeft className="h-4 w-4" /> Back to list
              </Button>
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label={`${entity} form`}
      className="space-y-6 pb-16"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {heading}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate(backTo)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving
              ? 'Saving…'
              : editing
                ? `Update ${entity}`
                : (submitLabel ?? `Add ${entity}`)}
          </Button>
        </div>
      </div>
      <section className="rounded-lg border p-4">{children}</section>
    </form>
  );
}
